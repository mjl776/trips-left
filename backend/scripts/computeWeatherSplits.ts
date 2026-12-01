/**
 * computeWeatherSplits.ts
 *
 * Rebuilds `player_weather_splits` from `player_stats` + `game_weather`.
 * See documentation/weather-splits/weather-splits-prd.md. The math lives in
 * src/weather/weather-splits.compute.ts (unit-tested); this script only
 * loads rows, writes the result and flushes the backend's stats cache.
 *
 * Runs after ingestions/pull_stats.py and ingestions/pull_weather.py
 * (.github/workflows/ingest-stats.yml). Each run deletes and rewrites the
 * whole table in one transaction, so running it twice gives the same table.
 * Nothing is computed per request: GET /player-weather-splits only reads the
 * stored rows.
 *
 * Usage:
 *   npx tsx scripts/computeWeatherSplits.ts
 *   npx tsx scripts/computeWeatherSplits.ts --dry-run
 *
 * Env:
 *   DATABASE_URL / DIRECT_URL  as for the backend
 *   MIN_WEATHER_GAMES          optional, default 3: minimum games in a
 *                              condition to get a percentile
 *   CACHE_FLUSH_URL / CACHE_FLUSH_TOKEN
 *                              optional, as in pull_stats.py
 */

import 'dotenv/config';
import { PrismaClient } from '../generated/prisma/client';
import {
  computeWeatherSplits,
  PlayerWeatherGame,
} from '../src/weather/weather-splits.compute';
import {
  DEFAULT_MIN_WEATHER_GAMES,
  RANKED_CONDITIONS,
  WEATHER_CONDITIONS,
  WEATHER_POSITIONS,
  WEATHER_SEASON_FROM,
} from '../src/weather/weather.models';

const prisma = new PrismaClient();
const REGULAR_SEASON_WEEKS = 18;
const CHUNK_SIZE = 1000;

function minWeatherGames(): number {
  const raw = process.env.MIN_WEATHER_GAMES;
  if (raw === undefined || raw === '') return DEFAULT_MIN_WEATHER_GAMES;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(
      `MIN_WEATHER_GAMES must be a whole number >= 1, got '${raw}'.`,
    );
  }
  return value;
}

// Each player-week is placed in its game by season + week + the team the
// player was on that week (player_stats.team), not players.team.
async function loadPlayerGames(): Promise<PlayerWeatherGame[]> {
  return prisma.$queryRaw<PlayerWeatherGame[]>`
    SELECT ps.player_id                  AS "playerId",
           p.position                    AS "position",
           ps.season::int                AS "season",
           gw.condition                  AS "condition",
           ps.pass_yd::float8            AS "passYd",
           ps.rush_yd::float8            AS "rushYd",
           ps.rec_yd::float8             AS "recYd",
           ps.passing_epa::float8        AS "passingEpa",
           ps.rushing_epa::float8        AS "rushingEpa",
           ps.receiving_epa::float8      AS "receivingEpa",
           (COALESCE(ps.fg_made_0_19, 0) + COALESCE(ps.fg_made_20_29, 0)
            + COALESCE(ps.fg_made_30_39, 0) + COALESCE(ps.fg_made_40_49, 0)
            + COALESCE(ps.fg_made_50_59, 0) + COALESCE(ps.fg_made_60p, 0))::float8
                                         AS "fgMade",
           ps.fg_miss::float8            AS "fgMiss"
    FROM player_stats ps
    JOIN players p ON p.player_id = ps.player_id
    JOIN game_weather gw
      ON gw.season = ps.season
     AND gw.week = ps.week
     AND ps.team IN (gw.home_team, gw.away_team)
    WHERE ps.season >= ${WEATHER_SEASON_FROM}
      AND p.position = ANY(${[...WEATHER_POSITIONS]})
      AND gw.condition = ANY(${[...WEATHER_CONDITIONS]})
  `;
}

// Regular-season rows from WEATHER_SEASON_FROM on that can't be placed in a game: no team yet (not
// backfilled), or no game_weather row for their team that week.
async function reportUnmatched() {
  const [counts] = await prisma.$queryRaw<{ noTeam: number; noGame: number }[]>`
    SELECT COUNT(*) FILTER (WHERE ps.team IS NULL)::int AS "noTeam",
           COUNT(*) FILTER (WHERE ps.team IS NOT NULL AND gw.game_id IS NULL)::int AS "noGame"
    FROM player_stats ps
    JOIN players p ON p.player_id = ps.player_id
    LEFT JOIN game_weather gw
      ON gw.season = ps.season AND gw.week = ps.week
     AND ps.team IN (gw.home_team, gw.away_team)
    WHERE ps.season >= ${WEATHER_SEASON_FROM}
      AND ps.week <= ${REGULAR_SEASON_WEEKS}
      AND p.position = ANY(${[...WEATHER_POSITIONS]})
  `;
  if (counts.noTeam || counts.noGame) {
    console.warn(
      `WARNING: ${counts.noTeam} player-week rows have no team and ${counts.noGame} ` +
        'have no game_weather match; they are left out of the splits. Backfill ' +
        'player_stats.team (pull_stats.py) and game_weather (pull_weather.py).',
    );
  }
}

// Same contract as pull_stats.py's flush: best effort, the TTL is the backstop.
async function flushBackendCache() {
  const url = process.env.CACHE_FLUSH_URL;
  const token = process.env.CACHE_FLUSH_TOKEN;
  if (!url || !token) {
    console.log(
      'CACHE_FLUSH_URL/CACHE_FLUSH_TOKEN not set; skipping backend cache flush.',
    );
    return;
  }
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
      body: JSON.stringify({ prefix: 'stats:' }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as { flushed?: number };
    console.log(`Flushed ${body.flushed ?? 0} backend cache entries.`);
  } catch (error) {
    console.warn(
      `WARNING: backend cache flush failed (${String(error)}); cached splits will refresh when the TTL expires.`,
    );
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const minGames = minWeatherGames();

  await reportUnmatched();
  const games = await loadPlayerGames();
  const splits = computeWeatherSplits(games, minGames);
  if (splits.length === 0) {
    console.log(
      'No player games matched a known-weather game; nothing to write.',
    );
    return;
  }

  console.log(
    `Seasons ${WEATHER_SEASON_FROM}-${splits[0].seasonTo} (each player's window starts at their first season), ` +
      `MIN_WEATHER_GAMES=${minGames}, ` +
      `${games.length} player-games -> ${splits.length} split rows.`,
  );
  for (const condition of RANKED_CONDITIONS) {
    const rows = splits.filter((s) => s.condition === condition);
    const withGames = rows.filter((s) => s.games > 0).length;
    const ranked = rows.filter(
      (s) => s.yardsDeltaPct !== null || s.fgPctDeltaPct !== null,
    ).length;
    console.log(
      `  ${condition}: ${withGames} players with a game, ${ranked} ranked`,
    );
  }

  if (dryRun) {
    console.log('[dry-run] not writing. Sample:', splits[0]);
    return;
  }

  // One transaction: readers see the old table or the new one, never half.
  await prisma.$transaction(
    async (tx) => {
      await tx.playerWeatherSplit.deleteMany();
      for (let i = 0; i < splits.length; i += CHUNK_SIZE) {
        await tx.playerWeatherSplit.createMany({
          data: splits.slice(i, i + CHUNK_SIZE),
        });
      }
    },
    { timeout: 120_000 },
  );
  console.log(`Done. Wrote ${splits.length} rows into player_weather_splits.`);
  await flushBackendCache();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
