import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPlayerWeatherSplits, hasWeatherSplits } from "../weatherSplits";
import type { PlayerWeatherSplits } from "@/types/PlayerTypes";

// Illustrative response, shaped like backend/src/weather/weather.models.ts.
const SAMPLE: PlayerWeatherSplits = {
  playerId: "p1",
  fullName: "Sample Receiver",
  position: "WR",
  seasonFrom: 2020,
  seasonTo: 2025,
  computedAt: "2026-11-25T12:00:00.000Z",
  baseline: { games: 60, avgYards: 72.4, avgEpa: 3.1, fgPct: null },
  splits: [
    { condition: "hot", games: 2, avgYards: 80, avgEpa: 4, fgAttempts: null, fgPct: null, deltaYards: 7.6, deltaEpa: 0.9, deltaFgPct: null, yardsDeltaPct: null, epaDeltaPct: null, fgPctDeltaPct: null },
    { condition: "cold", games: 4, avgYards: 61.5, avgEpa: 1.8, fgAttempts: null, fgPct: null, deltaYards: -10.9, deltaEpa: -1.3, deltaFgPct: null, yardsDeltaPct: 38, epaDeltaPct: 41, fgPctDeltaPct: null },
    { condition: "normal", games: 45, avgYards: 73, avgEpa: 3.2, fgAttempts: null, fgPct: null, deltaYards: 0.6, deltaEpa: 0.1, deltaFgPct: null, yardsDeltaPct: null, epaDeltaPct: null, fgPctDeltaPct: null },
    { condition: "indoor", games: 15, avgYards: 70.6, avgEpa: 2.8, fgAttempts: null, fgPct: null, deltaYards: -1.8, deltaEpa: -0.3, deltaFgPct: null, yardsDeltaPct: null, epaDeltaPct: null, fgPctDeltaPct: null },
  ],
};

describe("hasWeatherSplits", () => {
  it.each(["QB", "RB", "WR", "TE", "K"])("is true for %s", (position) => {
    expect(hasWeatherSplits(position)).toBe(true);
  });

  it("is false for DEF and unknown positions", () => {
    expect(hasWeatherSplits("DEF")).toBe(false);
    expect(hasWeatherSplits("")).toBe(false);
  });
});

describe("fetchPlayerWeatherSplits", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests player-weather-splits with the playerId and returns the body", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => SAMPLE }) as Response);
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchPlayerWeatherSplits("p1");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]), "http://example.com");
    expect(url.pathname).toMatch(/\/player-weather-splits$/);
    expect(url.searchParams.get("playerId")).toBe("p1");
    expect(result).toEqual(SAMPLE);
  });

  it("encodes the playerId", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => SAMPLE }) as Response);
    vi.stubGlobal("fetch", fetchMock);

    await fetchPlayerWeatherSplits("a&b");

    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("playerId=a%26b");
  });

  it("returns null when the response is not ok", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({}) }) as Response));

    expect(await fetchPlayerWeatherSplits("p1")).toBeNull();
  });

  it("returns null when the request throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));

    expect(await fetchPlayerWeatherSplits("p1")).toBeNull();
  });
});
