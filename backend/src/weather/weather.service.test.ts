import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma.service';
import { createPassThroughCacheProvider } from '../test/cache-mock';
import {
  createMockPrismaService,
  dec,
  MockPrismaService,
} from '../test/prisma-mock';
import { CacheService } from '../cache/cache.service';
import { WeatherService } from './weather.service';

const COMPUTED_AT = new Date('2026-11-25T12:00:00Z');

function splitRow(overrides: Record<string, unknown> = {}) {
  return {
    playerId: 'wr1',
    condition: 'cold',
    seasonFrom: 2020,
    seasonTo: 2025,
    games: 4,
    avgYards: dec(61.5),
    avgEpa: dec(1.25),
    fgAttempts: null,
    fgPct: null,
    baselineGames: 70,
    baselineAvgYards: dec(72),
    baselineAvgEpa: dec(2.1),
    baselineFgPct: null,
    deltaYards: dec(-10.5),
    deltaEpa: dec(-0.85),
    deltaFgPct: null,
    yardsDeltaPct: dec(31.2),
    epaDeltaPct: dec(40),
    fgPctDeltaPct: null,
    computedAt: COMPUTED_AT,
    ...overrides,
  };
}

describe('WeatherService', () => {
  let service: WeatherService;
  let prisma: MockPrismaService;
  let cache: { wrap: jest.Mock; statsTtlMs: number };

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WeatherService,
        { provide: PrismaService, useValue: prisma },
        createPassThroughCacheProvider(),
      ],
    }).compile();

    service = module.get(WeatherService);
    cache = module.get(CacheService);
    prisma.player.findUnique.mockResolvedValue({
      playerId: 'wr1',
      fullName: 'Sample Receiver',
      position: 'WR',
    });
  });

  it('rejects a missing playerId', async () => {
    await expect(service.getPlayerWeatherSplits({})).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.player.findUnique).not.toHaveBeenCalled();
  });

  it('throws NotFound for an unknown player', async () => {
    prisma.player.findUnique.mockResolvedValue(null);
    await expect(
      service.getPlayerWeatherSplits({ playerId: 'nope' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects DEF, which is out of scope', async () => {
    prisma.player.findUnique.mockResolvedValue({
      playerId: 'DEN',
      fullName: 'Denver Broncos',
      position: 'DEF',
    });
    await expect(
      service.getPlayerWeatherSplits({ playerId: 'DEN' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.playerWeatherSplit.findMany).not.toHaveBeenCalled();
  });

  it('maps stored rows and fills missing conditions with "no games"', async () => {
    prisma.playerWeatherSplit.findMany.mockResolvedValue([
      splitRow(),
      splitRow({
        condition: 'normal',
        games: 50,
        avgYards: dec(73),
        avgEpa: dec(2.2),
        deltaYards: dec(1),
        deltaEpa: dec(0.1),
        yardsDeltaPct: null,
        epaDeltaPct: null,
      }),
    ]);

    const result = await service.getPlayerWeatherSplits({ playerId: 'wr1' });

    expect(prisma.playerWeatherSplit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { playerId: 'wr1' } }),
    );
    expect(result).toMatchObject({
      playerId: 'wr1',
      fullName: 'Sample Receiver',
      position: 'WR',
      seasonFrom: 2020,
      seasonTo: 2025,
      computedAt: COMPUTED_AT.toISOString(),
      baseline: { games: 70, avgYards: 72, avgEpa: 2.1, fgPct: null },
    });
    expect(result.splits.map((s) => s.condition)).toEqual([
      'hot',
      'cold',
      'normal',
      'indoor',
    ]);
    expect(result.splits[1]).toEqual({
      condition: 'cold',
      games: 4,
      avgYards: 61.5,
      avgEpa: 1.25,
      fgAttempts: null,
      fgPct: null,
      deltaYards: -10.5,
      deltaEpa: -0.85,
      deltaFgPct: null,
      yardsDeltaPct: 31.2,
      epaDeltaPct: 40,
      fgPctDeltaPct: null,
    });
    expect(result.splits[0]).toMatchObject({
      condition: 'hot',
      games: 0,
      avgYards: null,
      yardsDeltaPct: null,
    });
    expect(result.splits[3]).toMatchObject({ condition: 'indoor', games: 0 });
  });

  it('maps kicker FG columns', async () => {
    prisma.player.findUnique.mockResolvedValue({
      playerId: 'k1',
      fullName: 'Sample Kicker',
      position: 'K',
    });
    prisma.playerWeatherSplit.findMany.mockResolvedValue([
      splitRow({
        playerId: 'k1',
        condition: 'hot',
        games: 3,
        avgYards: null,
        avgEpa: null,
        baselineAvgYards: null,
        baselineAvgEpa: null,
        deltaYards: null,
        deltaEpa: null,
        yardsDeltaPct: null,
        epaDeltaPct: null,
        fgAttempts: 7,
        fgPct: dec(71.43),
        baselineFgPct: dec(85),
        deltaFgPct: dec(-13.57),
        fgPctDeltaPct: dec(22.5),
      }),
    ]);

    const result = await service.getPlayerWeatherSplits({ playerId: 'k1' });

    expect(result.baseline).toEqual({
      games: 70,
      avgYards: null,
      avgEpa: null,
      fgPct: 85,
    });
    expect(result.splits[0]).toMatchObject({
      condition: 'hot',
      fgAttempts: 7,
      fgPct: 71.43,
      deltaFgPct: -13.57,
      fgPctDeltaPct: 22.5,
      avgYards: null,
    });
  });

  it('returns an empty shell when splits have not been computed', async () => {
    prisma.playerWeatherSplit.findMany.mockResolvedValue([]);

    const result = await service.getPlayerWeatherSplits({ playerId: 'wr1' });

    expect(result).toMatchObject({
      seasonFrom: null,
      seasonTo: null,
      computedAt: null,
      baseline: null,
    });
    expect(result.splits).toHaveLength(4);
    expect(result.splits.every((s) => s.games === 0)).toBe(true);
  });

  it('uses only the latest window if older rows linger', async () => {
    prisma.playerWeatherSplit.findMany.mockResolvedValue([
      splitRow({ seasonTo: 2025 }),
      splitRow({ seasonTo: 2024, condition: 'hot', games: 9 }),
    ]);

    const result = await service.getPlayerWeatherSplits({ playerId: 'wr1' });

    expect(result.seasonTo).toBe(2025);
    expect(result.splits[0]).toMatchObject({ condition: 'hot', games: 0 });
  });

  it('caches per player under the stats: prefix', async () => {
    prisma.playerWeatherSplit.findMany.mockResolvedValue([]);

    await service.getPlayerWeatherSplits({ playerId: 'wr1' });

    expect(cache.wrap).toHaveBeenCalledWith(
      'stats:weather-splits:wr1',
      cache.statsTtlMs,
      expect.any(Function),
    );
  });
});
