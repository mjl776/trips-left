import {
  computeWeatherSplits,
  percentRanks,
  PlayerWeatherGame,
} from './weather-splits.compute';
import { WeatherCondition, WeatherPosition } from './weather.models';

const AT = new Date('2026-11-29T00:00:00Z');

function game(
  playerId: string,
  position: WeatherPosition,
  condition: WeatherCondition,
  stats: Partial<PlayerWeatherGame> = {},
): PlayerWeatherGame {
  return {
    playerId,
    position,
    condition,
    season: 2024,
    passYd: null,
    rushYd: null,
    recYd: null,
    passingEpa: null,
    rushingEpa: null,
    receivingEpa: null,
    fgMade: null,
    fgMiss: null,
    ...stats,
  };
}

const repeat = (count: number, make: () => PlayerWeatherGame) =>
  Array.from({ length: count }, make);

function find(
  rows: ReturnType<typeof computeWeatherSplits>,
  playerId: string,
  condition: WeatherCondition,
) {
  const row = rows.find(
    (r) => r.playerId === playerId && r.condition === condition,
  );
  if (!row) throw new Error(`no row for ${playerId} ${condition}`);
  return row;
}

describe('percentRanks', () => {
  it('spreads distinct values from 0 to 100', () => {
    expect(percentRanks([3, 1, 2])).toEqual([100, 0, 50]);
  });

  it('averages ties', () => {
    expect(percentRanks([1, 2, 2, 3])).toEqual([0, 50, 50, 100]);
  });

  it('puts a lone value at 50', () => {
    expect(percentRanks([-4])).toEqual([50]);
  });
});

describe('computeWeatherSplits', () => {
  it('returns nothing for no games', () => {
    expect(computeWeatherSplits([], 3, AT)).toEqual([]);
  });

  it('uses each position’s yards and EPA formula', () => {
    const rows = computeWeatherSplits(
      [
        game('qb', 'QB', 'normal', {
          passYd: 250,
          rushYd: 20,
          passingEpa: 5,
          rushingEpa: 1,
          recYd: 99, // ignored for QBs
        }),
        game('rb', 'RB', 'normal', {
          rushYd: 80,
          recYd: 30,
          rushingEpa: 2,
          receivingEpa: 1.5,
          passYd: 99, // ignored for RBs
        }),
        game('wr', 'WR', 'normal', {
          recYd: 90,
          receivingEpa: 4,
          rushYd: 10, // WRs count rushing too (jet sweeps, gadget plays)
          rushingEpa: 0.5,
          passYd: 99, // ignored for WRs
        }),
        game('te', 'TE', 'normal', {
          recYd: 40,
          receivingEpa: 1,
          rushYd: 2,
          rushingEpa: -0.25,
        }),
      ],
      3,
      AT,
    );

    expect(find(rows, 'qb', 'normal')).toMatchObject({
      avgYards: 270,
      avgEpa: 6,
    });
    expect(find(rows, 'rb', 'normal')).toMatchObject({
      avgYards: 110,
      avgEpa: 3.5,
    });
    expect(find(rows, 'wr', 'normal')).toMatchObject({
      avgYards: 100,
      avgEpa: 4.5,
    });
    expect(find(rows, 'te', 'normal')).toMatchObject({
      avgYards: 42,
      avgEpa: 0.75,
    });
  });

  it('pools the baseline over all normal + indoor games, not an average of the two rows', () => {
    const rows = computeWeatherSplits(
      [
        // 3 normal games at 100 yds and 1 indoor game at 20 yds: pooled is
        // 320 / 4 = 80; averaging the two rows would give (100 + 20) / 2 = 60.
        ...repeat(3, () =>
          game('rb', 'RB', 'normal', { rushYd: 100, rushingEpa: 2 }),
        ),
        game('rb', 'RB', 'indoor', { rushYd: 20, rushingEpa: -2 }),
        ...repeat(3, () =>
          game('rb', 'RB', 'hot', { rushYd: 50, rushingEpa: 0 }),
        ),
      ],
      3,
      AT,
    );

    expect(find(rows, 'rb', 'normal').avgYards).toBe(100);
    expect(find(rows, 'rb', 'indoor').avgYards).toBe(20);
    expect(find(rows, 'rb', 'hot')).toMatchObject({
      baselineGames: 4,
      baselineAvgYards: 80,
      baselineAvgEpa: 1, // (3 * 2 - 2) / 4, not (2 + -2) / 2 = 0
      deltaYards: -30,
      deltaEpa: -1,
    });
  });

  it('pools the kicker baseline by attempts across normal + indoor', () => {
    const rows = computeWeatherSplits(
      [
        // Normal 9/10, indoor 1/5: pooled 10/15 = 66.67%, not (90 + 20) / 2.
        game('k', 'K', 'normal', { fgMade: 9, fgMiss: 1 }),
        game('k', 'K', 'indoor', { fgMade: 1, fgMiss: 4 }),
      ],
      3,
      AT,
    );
    expect(find(rows, 'k', 'normal').baselineFgPct).toBe(66.67);
  });

  it('leaves deltas and percentiles null when a player has no baseline games', () => {
    const rows = computeWeatherSplits(
      [
        ...repeat(3, () => game('wr', 'WR', 'cold', { recYd: 60 })),
        // Another WR so the cold group has someone else to rank against.
        game('wr2', 'WR', 'normal', { recYd: 60 }),
        ...repeat(3, () => game('wr2', 'WR', 'cold', { recYd: 40 })),
      ],
      3,
      AT,
    );
    expect(find(rows, 'wr', 'cold')).toMatchObject({
      games: 3,
      avgYards: 60,
      baselineGames: 0,
      baselineAvgYards: null,
      deltaYards: null,
      deltaEpa: null,
      yardsDeltaPct: null,
      epaDeltaPct: null,
    });
    // wr2 is ranked alone in its group.
    expect(find(rows, 'wr2', 'cold').yardsDeltaPct).toBe(50);
  });

  it('ranks at exactly the minimum and not one game below it', () => {
    const games = [
      // Two players with a baseline: one with exactly 3 cold games, one with 2.
      game('three', 'TE', 'normal', { recYd: 50 }),
      ...repeat(3, () => game('three', 'TE', 'cold', { recYd: 40 })),
      game('two', 'TE', 'normal', { recYd: 50 }),
      ...repeat(2, () => game('two', 'TE', 'cold', { recYd: 40 })),
    ];
    const rows = computeWeatherSplits(games, 3, AT);
    expect(find(rows, 'three', 'cold').epaDeltaPct).not.toBeNull();
    expect(find(rows, 'two', 'cold')).toMatchObject({
      games: 2,
      avgYards: 40,
      deltaYards: -10,
      epaDeltaPct: null,
      yardsDeltaPct: null,
    });
  });

  it('builds the baseline from normal + indoor games and takes absolute deltas', () => {
    const rows = computeWeatherSplits(
      [
        game('wr', 'WR', 'normal', { recYd: 100, receivingEpa: 4 }),
        game('wr', 'WR', 'indoor', { recYd: 60, receivingEpa: 2 }),
        game('wr', 'WR', 'cold', { recYd: 50, receivingEpa: -1 }),
      ],
      1,
      AT,
    );

    const cold = find(rows, 'wr', 'cold');
    expect(cold).toMatchObject({
      games: 1,
      avgYards: 50,
      baselineGames: 2,
      baselineAvgYards: 80,
      baselineAvgEpa: 3,
      deltaYards: -30,
      deltaEpa: -4,
    });
    // Baseline is repeated on every row.
    expect(find(rows, 'wr', 'normal').baselineAvgYards).toBe(80);
  });

  it('emits all four conditions, with "no games" rows for empty ones', () => {
    const rows = computeWeatherSplits(
      [game('wr', 'WR', 'normal', { recYd: 70 })],
      3,
      AT,
    );

    expect(rows.map((r) => r.condition).sort()).toEqual([
      'cold',
      'hot',
      'indoor',
      'normal',
    ]);
    expect(find(rows, 'wr', 'hot')).toMatchObject({
      games: 0,
      avgYards: null,
      avgEpa: null,
      deltaYards: null,
      yardsDeltaPct: null,
      baselineGames: 1,
      baselineAvgYards: 70,
    });
  });

  it('treats missing stat columns in a game as zero', () => {
    const rows = computeWeatherSplits(
      [
        game('qb', 'QB', 'normal', { passYd: 200, passingEpa: 3 }), // no rush
        game('qb', 'QB', 'normal', { passYd: 100, rushYd: 10, rushingEpa: 1 }),
      ],
      3,
      AT,
    );
    expect(find(rows, 'qb', 'normal')).toMatchObject({
      avgYards: 155,
      avgEpa: 2,
    });
  });

  it('pools kicker FG% across games instead of averaging per-game %', () => {
    const rows = computeWeatherSplits(
      [
        // 1/1 and 2/4 -> pooled 3/5 = 60% (per-game average would be 75%)
        game('k', 'K', 'cold', { fgMade: 1, fgMiss: 0 }),
        game('k', 'K', 'cold', { fgMade: 2, fgMiss: 2 }),
        game('k', 'K', 'cold', { fgMade: 0, fgMiss: 0 }), // no attempts
        game('k', 'K', 'normal', { fgMade: 4, fgMiss: 1 }),
      ],
      3,
      AT,
    );

    expect(find(rows, 'k', 'cold')).toMatchObject({
      games: 3,
      fgAttempts: 5,
      fgPct: 60,
      baselineFgPct: 80,
      deltaFgPct: -20,
      // Yards/EPA are null for kickers.
      avgYards: null,
      avgEpa: null,
      deltaYards: null,
      yardsDeltaPct: null,
      epaDeltaPct: null,
    });
  });

  it('nulls FG columns for non-kickers', () => {
    const rows = computeWeatherSplits(
      [game('wr', 'WR', 'hot', { recYd: 10 })],
      1,
      AT,
    );
    expect(find(rows, 'wr', 'hot')).toMatchObject({
      fgAttempts: null,
      fgPct: null,
      baselineFgPct: null,
      deltaFgPct: null,
      fgPctDeltaPct: null,
    });
  });

  it('gives kickers with no attempts a null FG% and no percentile', () => {
    const rows = computeWeatherSplits(
      [
        ...repeat(3, () => game('k', 'K', 'hot', { fgMade: 0, fgMiss: 0 })),
        game('k', 'K', 'normal', { fgMade: 1, fgMiss: 0 }),
      ],
      3,
      AT,
    );
    expect(find(rows, 'k', 'hot')).toMatchObject({
      fgAttempts: 0,
      fgPct: null,
      deltaFgPct: null,
      fgPctDeltaPct: null,
    });
  });

  it('ranks hot/cold deltas within position, only at or above the minimum', () => {
    const games = [
      // Three WRs with 3 cold games each, baseline 100 yds.
      ...['a', 'b', 'c'].flatMap((id, i) => [
        game(id, 'WR', 'normal', { recYd: 100, receivingEpa: 0 }),
        ...repeat(3, () =>
          game(id, 'WR', 'cold', { recYd: 80 + i * 10, receivingEpa: i }),
        ),
      ]),
      // A fourth WR under the minimum (2 cold games).
      game('d', 'WR', 'normal', { recYd: 100 }),
      ...repeat(2, () => game('d', 'WR', 'cold', { recYd: 200 })),
      // A TE ranks only against TEs.
      game('te', 'TE', 'normal', { recYd: 50 }),
      ...repeat(3, () => game('te', 'TE', 'cold', { recYd: 10 })),
    ];
    const rows = computeWeatherSplits(games, 3, AT);

    expect(find(rows, 'a', 'cold').yardsDeltaPct).toBe(0);
    expect(find(rows, 'b', 'cold').yardsDeltaPct).toBe(50);
    expect(find(rows, 'c', 'cold').yardsDeltaPct).toBe(100);
    expect(find(rows, 'c', 'cold').epaDeltaPct).toBe(100);

    // Under the minimum: averages and games stay, percentile is null.
    expect(find(rows, 'd', 'cold')).toMatchObject({
      games: 2,
      avgYards: 200,
      deltaYards: 100,
      yardsDeltaPct: null,
      epaDeltaPct: null,
    });

    // Only TE in the group -> 50, unaffected by the WRs.
    expect(find(rows, 'te', 'cold').yardsDeltaPct).toBe(50);
  });

  it('never ranks normal or indoor rows', () => {
    const games = ['a', 'b'].flatMap((id, i) => [
      ...repeat(5, () => game(id, 'WR', 'normal', { recYd: 50 + i })),
      ...repeat(5, () => game(id, 'WR', 'indoor', { recYd: 60 + i })),
    ]);
    const rows = computeWeatherSplits(games, 3, AT);

    for (const row of rows.filter((r) =>
      ['normal', 'indoor'].includes(r.condition),
    )) {
      expect(row.yardsDeltaPct).toBeNull();
      expect(row.epaDeltaPct).toBeNull();
      expect(row.fgPctDeltaPct).toBeNull();
    }
  });

  it('respects a raised minimum', () => {
    const games = [
      game('a', 'WR', 'normal', { recYd: 100 }),
      ...repeat(3, () => game('a', 'WR', 'hot', { recYd: 90 })),
    ];
    expect(
      find(computeWeatherSplits(games, 3, AT), 'a', 'hot').yardsDeltaPct,
    ).toBe(50);
    expect(
      find(computeWeatherSplits(games, 5, AT), 'a', 'hot').yardsDeltaPct,
    ).toBeNull();
  });

  it('stamps the window and computedAt, rounding stored values', () => {
    const rows = computeWeatherSplits(
      [
        game('wr', 'WR', 'normal', {
          season: 2021,
          recYd: 10,
          receivingEpa: 0.1,
        }),
        game('wr', 'WR', 'normal', {
          season: 2025,
          recYd: 11,
          receivingEpa: 0.2,
        }),
        game('wr', 'WR', 'normal', {
          season: 2025,
          recYd: 11,
          receivingEpa: 0.2,
        }),
      ],
      3,
      AT,
    );
    expect(find(rows, 'wr', 'normal')).toMatchObject({
      seasonFrom: 2021,
      seasonTo: 2025,
      computedAt: AT,
      avgYards: 10.67,
      avgEpa: 0.167,
    });
  });

  it("starts each player's window at their own first season, on every condition row", () => {
    const rows = computeWeatherSplits(
      [
        // Out of season order, so the first season isn't just the first row.
        game('vet', 'QB', 'normal', { season: 2015 }),
        game('vet', 'QB', 'cold', { season: 2009 }),
        game('vet', 'QB', 'indoor', { season: 2026 }),
        game('rookie', 'QB', 'normal', { season: 2025 }),
      ],
      3,
      AT,
    );
    for (const condition of ['hot', 'cold', 'normal', 'indoor'] as const) {
      expect(find(rows, 'vet', condition)).toMatchObject({
        seasonFrom: 2009,
        seasonTo: 2026,
      });
      // seasonTo is the latest season ingested, shared by everyone.
      expect(find(rows, 'rookie', condition)).toMatchObject({
        seasonFrom: 2025,
        seasonTo: 2026,
      });
    }
  });
});
