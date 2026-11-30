import type { PlayerWeatherSplits, WeatherCondition, WeatherSplit } from "@/types/PlayerTypes";

// Illustrative mock data for tests, not real stats. Adapted from the design
// handoff's samples into the real GET /player-weather-splits shape. The RB
// sample, the QB's Hot row and the kicker's Normal/Indoor attempts are
// invented placeholders. Don't use these as expected values for the backend
// calculation.

const empty = (condition: WeatherCondition): WeatherSplit => ({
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

const offense = (
    condition: WeatherCondition,
    games: number,
    avgYards: number,
    avgEpa: number,
    delta?: { yards: number; epa: number; percentile: number | null },
): WeatherSplit => ({
    ...empty(condition),
    games,
    avgYards,
    avgEpa,
    deltaYards: delta?.yards ?? null,
    deltaEpa: delta?.epa ?? null,
    yardsDeltaPct: delta?.percentile ?? null,
    epaDeltaPct: delta?.percentile ?? null,
});

const kicking = (
    condition: WeatherCondition,
    games: number,
    fgPct: number | null,
    fgAttempts: number,
    delta?: { pts: number; percentile: number | null },
): WeatherSplit => ({
    ...empty(condition),
    games,
    fgPct,
    fgAttempts,
    deltaFgPct: delta?.pts ?? null,
    fgPctDeltaPct: delta?.percentile ?? null,
});

const meta = (position: string, fullName: string) => ({
    playerId: `fixture-${position.toLowerCase()}`,
    fullName,
    position,
    seasonFrom: 2020,
    seasonTo: 2026,
    computedAt: "2026-11-29T00:00:00.000Z",
});

// Full data: both Hot and Cold ranked.
export const rbSplits: PlayerWeatherSplits = {
    ...meta("RB", "Sample Runningback"),
    baseline: { games: 50, avgYards: 71.8, avgEpa: 1.3, fgPct: null },
    splits: [
        offense("hot", 5, 66.3, 0.7, { yards: -5.5, epa: -0.6, percentile: 38 }),
        offense("cold", 6, 84.2, 3.1, { yards: 12.4, epa: 1.8, percentile: 81 }),
        offense("normal", 40, 72.1, 1.3),
        offense("indoor", 10, 70.6, 1.3),
    ],
};

// Hot under the minimum (2 games), Cold ranked.
export const qbSplits: PlayerWeatherSplits = {
    ...meta("QB", "Sample Quarterback"),
    baseline: { games: 40, avgYards: 259.68, avgEpa: 4.08, fgPct: null },
    splits: [
        offense("hot", 2, 248, 3.5, { yards: -12, epa: -0.6, percentile: null }),
        offense("cold", 7, 241, 3.2, { yards: -18, epa: -0.9, percentile: 22 }),
        offense("normal", 31, 259, 4.1),
        offense("indoor", 9, 262, 4.0),
    ],
};

// No Hot games, Cold ranked.
export const wrSplits: PlayerWeatherSplits = {
    ...meta("WR", "Sample Receiver"),
    baseline: { games: 42, avgYards: 57.33, avgEpa: 1.1, fgPct: null },
    splits: [
        empty("hot"),
        offense("cold", 3, 61, 1.4, { yards: 4, epa: 0.3, percentile: 68 }),
        offense("normal", 14, 58, 1.1),
        offense("indoor", 28, 57, 1.1),
    ],
};

export const kSplits: PlayerWeatherSplits = {
    ...meta("K", "Sample Kicker"),
    baseline: { games: 70, avgYards: null, avgEpa: null, fgPct: 84.3 },
    splits: [
        kicking("hot", 4, 75.0, 8, { pts: -9.3, percentile: 18 }),
        kicking("cold", 5, 90.0, 10, { pts: 5.7, percentile: 77 }),
        kicking("normal", 48, 84.3, 89),
        kicking("indoor", 22, 84.3, 51),
    ],
};

// What the API returns before any splits are computed for a player.
export const noSplits: PlayerWeatherSplits = {
    ...meta("WR", "Sample Rookie"),
    seasonFrom: null,
    seasonTo: null,
    computedAt: null,
    baseline: null,
    splits: (["hot", "cold", "normal", "indoor"] as const).map(empty),
};
