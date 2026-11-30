import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CacheService } from '../cache/cache.service';
import {
  PlayerWeatherSplits,
  PlayerWeatherSplitsQuery,
  WEATHER_CONDITIONS,
  WEATHER_POSITIONS,
  WeatherCondition,
  WeatherSplit,
} from './weather.models';

type DecimalLike = { toNumber(): number } | null;
const num = (value: DecimalLike) => (value === null ? null : value.toNumber());

const emptySplit = (condition: WeatherCondition): WeatherSplit => ({
  condition,
  games: 0,
  avgYards: null,
  avgEpa: null,
  fgAttempts: null,
  fgPct: null,
  deltaYards: null,
  deltaEpa: null,
  deltaFgPct: null,
  yardsDeltaPct: null,
  epaDeltaPct: null,
  fgPctDeltaPct: null,
});

// Read-only: splits are precomputed by scripts/computeWeatherSplits.ts, so a
// request is a lookup of one player's stored rows (cached under `stats:`,
// which that script flushes after each rebuild).
@Injectable()
export class WeatherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async getPlayerWeatherSplits({
    playerId,
  }: PlayerWeatherSplitsQuery): Promise<PlayerWeatherSplits> {
    if (!playerId) {
      throw new BadRequestException('playerId is required');
    }
    const player = await this.prisma.player.findUnique({ where: { playerId } });
    if (!player) {
      throw new NotFoundException(`Player ${playerId} not found`);
    }
    if (!(WEATHER_POSITIONS as readonly string[]).includes(player.position)) {
      throw new BadRequestException(
        `Weather splits are not available for ${player.position}`,
      );
    }

    return this.cache.wrap(
      `stats:weather-splits:${playerId}`,
      this.cache.statsTtlMs,
      () => this.loadSplits(player),
    );
  }

  private async loadSplits(player: {
    playerId: string;
    fullName: string;
    position: string;
  }): Promise<PlayerWeatherSplits> {
    const rows = await this.prisma.playerWeatherSplit.findMany({
      where: { playerId: player.playerId },
      orderBy: [{ seasonTo: 'desc' }, { seasonFrom: 'asc' }],
    });

    // The table is rebuilt whole, so there's normally one window; if more
    // exist, use the latest one.
    const latest = rows[0];
    const window = latest
      ? rows.filter(
          (r) =>
            r.seasonFrom === latest.seasonFrom &&
            r.seasonTo === latest.seasonTo,
        )
      : [];

    const splits = WEATHER_CONDITIONS.map((condition) => {
      const row = window.find((r) => r.condition === condition);
      if (!row) return emptySplit(condition);
      return {
        condition,
        games: row.games,
        avgYards: num(row.avgYards),
        avgEpa: num(row.avgEpa),
        fgAttempts: row.fgAttempts,
        fgPct: num(row.fgPct),
        deltaYards: num(row.deltaYards),
        deltaEpa: num(row.deltaEpa),
        deltaFgPct: num(row.deltaFgPct),
        yardsDeltaPct: num(row.yardsDeltaPct),
        epaDeltaPct: num(row.epaDeltaPct),
        fgPctDeltaPct: num(row.fgPctDeltaPct),
      };
    });

    return {
      playerId: player.playerId,
      fullName: player.fullName,
      position: player.position,
      seasonFrom: latest?.seasonFrom ?? null,
      seasonTo: latest?.seasonTo ?? null,
      computedAt: latest ? latest.computedAt.toISOString() : null,
      baseline: latest
        ? {
            games: latest.baselineGames,
            avgYards: num(latest.baselineAvgYards),
            avgEpa: num(latest.baselineAvgEpa),
            fgPct: num(latest.baselineFgPct),
          }
        : null,
      splits,
    };
  }
}
