// Pure weather-splits math, run by scripts/computeWeatherSplits.ts. Kept free
// of Prisma/Nest so every PRD rule (baseline, deltas, pooled FG%, minimum
// games, hot/cold-only percentiles) is unit-tested in Jest.
import {
  BASELINE_CONDITIONS,
  RANKED_CONDITIONS,
  WEATHER_CONDITIONS,
  WeatherCondition,
  WeatherPosition,
} from './weather.models';

// One player-week matched to a known-weather game (season + week + team).
export type PlayerWeatherGame = {
  playerId: string;
  position: WeatherPosition;
  season: number;
  condition: WeatherCondition;
  passYd: number | null;
  rushYd: number | null;
  recYd: number | null;
  passingEpa: number | null;
  rushingEpa: number | null;
  receivingEpa: number | null;
  fgMade: number | null; // sum of the fg_made_* distance tiers
  fgMiss: number | null;
};

// Matches the PlayerWeatherSplit Prisma model's create input.
export type ComputedWeatherSplit = {
  playerId: string;
  condition: WeatherCondition;
  seasonFrom: number;
  seasonTo: number;
  games: number;
  avgYards: number | null;
  avgEpa: number | null;
  fgAttempts: number | null;
  fgPct: number | null;
  baselineGames: number;
  baselineAvgYards: number | null;
  baselineAvgEpa: number | null;
  baselineFgPct: number | null;
  deltaYards: number | null;
  deltaEpa: number | null;
  deltaFgPct: number | null;
  yardsDeltaPct: number | null;
  epaDeltaPct: number | null;
  fgPctDeltaPct: number | null;
  computedAt: Date;
};

const n = (value: number | null) => value ?? 0;

// Per-game yards / EPA by position (PRD *Metrics*): QBs count passing +
// rushing, RBs/WRs/TEs count rushing + receiving. Kickers use FG% instead.
function gameYards(g: PlayerWeatherGame): number {
  return g.position === 'QB'
    ? n(g.passYd) + n(g.rushYd)
    : n(g.rushYd) + n(g.recYd);
}

function gameEpa(g: PlayerWeatherGame): number {
  return g.position === 'QB'
    ? n(g.passingEpa) + n(g.rushingEpa)
    : n(g.rushingEpa) + n(g.receivingEpa);
}

type Totals = {
  games: number;
  yards: number;
  epa: number;
  fgMade: number;
  fgAttempts: number;
};

const emptyTotals = (): Totals => ({
  games: 0,
  yards: 0,
  epa: 0,
  fgMade: 0,
  fgAttempts: 0,
});

function add(totals: Totals, g: PlayerWeatherGame) {
  totals.games += 1;
  totals.yards += gameYards(g);
  totals.epa += gameEpa(g);
  totals.fgMade += n(g.fgMade);
  totals.fgAttempts += n(g.fgMade) + n(g.fgMiss);
}

const perGame = (total: number, games: number) =>
  games > 0 ? total / games : null;
// Pooled across games (not an average of per-game %), as 0-100.
const fgPct = (t: Totals) =>
  t.fgAttempts > 0 ? (t.fgMade / t.fgAttempts) * 100 : null;
const minus = (a: number | null, b: number | null) =>
  a === null || b === null ? null : a - b;
const round = (value: number | null, places: number) =>
  value === null ? null : Number(value.toFixed(places));

// Percent rank (0-100) of each value among `values`, ties averaged. A lone
// value sits at 50.
export function percentRanks(values: number[]): number[] {
  if (values.length === 1) return [50];
  const sorted = [...values].sort((a, b) => a - b);
  return values.map((value) => {
    const below = sorted.filter((v) => v < value).length;
    const ties = sorted.filter((v) => v === value).length;
    const averageRank = below + (ties + 1) / 2; // 1-based
    return ((averageRank - 1) / (values.length - 1)) * 100;
  });
}

export function computeWeatherSplits(
  games: readonly PlayerWeatherGame[],
  minGames: number,
  computedAt: Date = new Date(),
): ComputedWeatherSplit[] {
  if (games.length === 0) return [];
  const seasonTo = Math.max(...games.map((g) => g.season));

  // seasonFrom is per player (their first matched season, i.e. their career
  // window); seasonTo is the latest season ingested, shared by everyone.
  type PlayerTotals = {
    position: WeatherPosition;
    firstSeason: number;
    baseline: Totals;
    byCondition: Map<WeatherCondition, Totals>;
  };
  const players = new Map<string, PlayerTotals>();
  for (const g of games) {
    let player = players.get(g.playerId);
    if (!player) {
      player = {
        position: g.position,
        firstSeason: g.season,
        baseline: emptyTotals(),
        byCondition: new Map(WEATHER_CONDITIONS.map((c) => [c, emptyTotals()])),
      };
      players.set(g.playerId, player);
    }
    player.firstSeason = Math.min(player.firstSeason, g.season);
    add(player.byCondition.get(g.condition)!, g);
    if (BASELINE_CONDITIONS.includes(g.condition)) add(player.baseline, g);
  }

  // Unrounded values; rounding happens last so deltas/ranks use full precision.
  const rows: ComputedWeatherSplit[] = [];
  for (const [playerId, player] of players) {
    const isKicker = player.position === 'K';
    const b = player.baseline;
    const baselineAvgYards = isKicker ? null : perGame(b.yards, b.games);
    const baselineAvgEpa = isKicker ? null : perGame(b.epa, b.games);
    const baselineFgPct = isKicker ? fgPct(b) : null;

    // Every player gets all four conditions, so "No games" rows exist too.
    for (const condition of WEATHER_CONDITIONS) {
      const t = player.byCondition.get(condition)!;
      const avgYards = isKicker ? null : perGame(t.yards, t.games);
      const avgEpa = isKicker ? null : perGame(t.epa, t.games);
      const conditionFgPct = isKicker ? fgPct(t) : null;
      rows.push({
        playerId,
        condition,
        seasonFrom: player.firstSeason,
        seasonTo,
        games: t.games,
        avgYards,
        avgEpa,
        fgAttempts: isKicker ? t.fgAttempts : null,
        fgPct: conditionFgPct,
        baselineGames: b.games,
        baselineAvgYards,
        baselineAvgEpa,
        baselineFgPct,
        deltaYards: minus(avgYards, baselineAvgYards),
        deltaEpa: minus(avgEpa, baselineAvgEpa),
        deltaFgPct: minus(conditionFgPct, baselineFgPct),
        yardsDeltaPct: null,
        epaDeltaPct: null,
        fgPctDeltaPct: null,
        computedAt,
      });
    }
  }

  // Percentiles: hot/cold only, within position x condition, among rows with
  // at least `minGames` games and a delta to rank.
  const metrics = [
    ['deltaYards', 'yardsDeltaPct'],
    ['deltaEpa', 'epaDeltaPct'],
    ['deltaFgPct', 'fgPctDeltaPct'],
  ] as const;
  const groups = new Map<string, ComputedWeatherSplit[]>();
  for (const row of rows) {
    if (!RANKED_CONDITIONS.includes(row.condition) || row.games < minGames) {
      continue;
    }
    const key = `${players.get(row.playerId)!.position}:${row.condition}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const group of groups.values()) {
    for (const [delta, out] of metrics) {
      const rankable = group.filter((row) => row[delta] !== null);
      if (rankable.length === 0) continue;
      const ranks = percentRanks(rankable.map((row) => row[delta]!));
      rankable.forEach((row, i) => (row[out] = ranks[i]));
    }
  }

  return rows.map((row) => ({
    ...row,
    avgYards: round(row.avgYards, 2),
    avgEpa: round(row.avgEpa, 3),
    fgPct: round(row.fgPct, 2),
    baselineAvgYards: round(row.baselineAvgYards, 2),
    baselineAvgEpa: round(row.baselineAvgEpa, 3),
    baselineFgPct: round(row.baselineFgPct, 2),
    deltaYards: round(row.deltaYards, 2),
    deltaEpa: round(row.deltaEpa, 3),
    deltaFgPct: round(row.deltaFgPct, 2),
    yardsDeltaPct: round(row.yardsDeltaPct, 2),
    epaDeltaPct: round(row.epaDeltaPct, 2),
    fgPctDeltaPct: round(row.fgPctDeltaPct, 2),
  }));
}
