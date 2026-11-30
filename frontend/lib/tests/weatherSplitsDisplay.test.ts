import { describe, expect, it } from "vitest";
import {
    formatGames,
    formatNumber,
    formatSigned,
    hasNoSplits,
    positionPlural,
    rankedPanelState,
    underMinimumText,
} from "../weatherSplitsDisplay";
import type { PlayerWeatherSplits, WeatherSplit } from "@/types/PlayerTypes";

const split = (overrides: Partial<WeatherSplit>): WeatherSplit => ({
    condition: "hot",
    games: 5,
    avgYards: 66.3,
    avgEpa: 0.7,
    fgAttempts: null,
    fgPct: null,
    deltaYards: -5.5,
    deltaEpa: -0.6,
    deltaFgPct: null,
    yardsDeltaPct: 40,
    epaDeltaPct: 38,
    fgPctDeltaPct: null,
    ...overrides,
});

describe("formatNumber / formatSigned", () => {
    it("rounds to one decimal by default", () => {
        expect(formatNumber(259.68)).toBe("259.7");
        expect(formatSigned(4.08)).toBe("+4.1");
    });

    it("uses U+2212 for negatives, never a hyphen", () => {
        expect(formatSigned(-18.7)).toBe("−18.7");
        expect(formatNumber(-1.25)).toBe("−1.3");
        expect(formatSigned(-0.6)).not.toContain("-");
    });

    it("puts + on positive signed values only", () => {
        expect(formatSigned(12.4)).toBe("+12.4");
        expect(formatNumber(12.4)).toBe("12.4");
    });

    it("never signs a value that rounds to zero", () => {
        expect(formatSigned(-0.04)).toBe("0.0");
        expect(formatSigned(0.04)).toBe("0.0");
        expect(formatNumber(-0.04)).toBe("0.0");
    });
});

describe("copy helpers", () => {
    it("pluralizes games", () => {
        expect(formatGames(1)).toBe("1 game");
        expect(formatGames(2)).toBe("2 games");
        expect(underMinimumText(1)).toBe("1 game, not enough to rank");
        expect(underMinimumText(2)).toBe("2 games, not enough to rank");
    });

    it("says kickers for K and adds s otherwise", () => {
        expect(positionPlural("K")).toBe("kickers");
        expect(positionPlural("QB")).toBe("QBs");
    });
});

describe("rankedPanelState", () => {
    it("is no_games with zero games", () => {
        expect(rankedPanelState(split({ games: 0 }), "WR")).toBe("no_games");
    });

    it("is ranked when the EPA percentile is set (FG% percentile for K)", () => {
        expect(rankedPanelState(split({}), "RB")).toBe("ranked");
        expect(
            rankedPanelState(split({ epaDeltaPct: null, fgAttempts: 8, fgPct: 75, deltaFgPct: -9.3, fgPctDeltaPct: 18 }), "K"),
        ).toBe("ranked");
    });

    it("is under_minimum with games and a delta but no percentile", () => {
        expect(rankedPanelState(split({ games: 2, epaDeltaPct: null }), "QB")).toBe("under_minimum");
    });

    it("is no_baseline when there is nothing to compare with", () => {
        expect(rankedPanelState(split({ epaDeltaPct: null, deltaEpa: null, deltaYards: null }), "WR")).toBe("no_baseline");
    });

    it("is no_attempts for a kicker with games but no FG attempts", () => {
        expect(rankedPanelState(split({ fgAttempts: 0, fgPct: null }), "K")).toBe("no_attempts");
    });
});

describe("hasNoSplits", () => {
    const base: PlayerWeatherSplits = {
        playerId: "p1",
        fullName: "Test",
        position: "WR",
        seasonFrom: 2020,
        seasonTo: 2026,
        computedAt: "2026-11-29T00:00:00.000Z",
        baseline: { games: 1, avgYards: 1, avgEpa: 0, fgPct: null },
        splits: [split({ condition: "normal", games: 1 })],
    };

    it("is true when nothing has been computed", () => {
        expect(hasNoSplits({ ...base, seasonFrom: null, seasonTo: null, baseline: null, splits: [split({ games: 0 })] })).toBe(true);
    });

    it("is false when any condition has games", () => {
        expect(hasNoSplits(base)).toBe(false);
    });
});
