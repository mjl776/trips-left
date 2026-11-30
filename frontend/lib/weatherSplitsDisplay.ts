import type { PlayerWeatherSplits, WeatherCondition, WeatherSplit } from "@/types/PlayerTypes";

// Display rules for the Weather Splits section of IndividualPlayerCardOverlay
// (documentation/weather-splits/). Values arrive unrounded-enough from the API
// (2-3 decimals) and are rounded only here, for display.

export const WEATHER_CONDITION_LABELS: Record<WeatherCondition, { name: string; temperature: string }> = {
  hot: { name: "Hot", temperature: "85°F+" },
  cold: { name: "Cold", temperature: "32°F or below" },
  normal: { name: "Normal", temperature: "33–84°F" },
  indoor: { name: "Indoor", temperature: "Dome or closed roof" },
};

const MINUS = "−";

// Values that round to zero never get a sign, so there is no "−0.0".
// Unsigned value, with U+2212 for negatives: 66.3, −1.2.
export function formatNumber(value: number, decimals = 1): string {
  const text = Math.abs(value).toFixed(decimals);
  return value < 0 && Number(text) !== 0 ? `${MINUS}${text}` : text;
}

// Signed value for EPA and deltas: +0.7, −5.5, 0.0.
export function formatSigned(value: number, decimals = 1): string {
  const text = Math.abs(value).toFixed(decimals);
  if (Number(text) === 0) return text;
  return `${value < 0 ? MINUS : "+"}${text}`;
}

export function formatGames(games: number): string {
  return `${games} ${games === 1 ? "game" : "games"}`;
}

// "QBs", "kickers": used in the footnote.
export function positionPlural(position: string): string {
  return position === "K" ? "kickers" : `${position}s`;
}

export function isKicker(position: string): boolean {
  return position === "K";
}

// Hot/Cold panel state.
// - no_games: no games in this condition
// - no_attempts: kicker with games but no FG attempts in this condition
// - no_baseline: games, but nothing to compare with (no delta)
// - ranked: has a position percentile
// - under_minimum: games and a delta, but below the minimum to rank
export type RankedPanelState = "no_games" | "no_attempts" | "no_baseline" | "ranked" | "under_minimum";

export function percentileFor(split: WeatherSplit, position: string): number | null {
  return isKicker(position) ? split.fgPctDeltaPct : split.epaDeltaPct;
}

export function rankedPanelState(split: WeatherSplit, position: string): RankedPanelState {
  if (split.games === 0) return "no_games";
  const kicker = isKicker(position);
  if (kicker && !split.fgAttempts) return "no_attempts";
  if (percentileFor(split, position) !== null) return "ranked";
  const delta = kicker ? split.deltaFgPct : split.deltaEpa;
  if (delta === null) return "no_baseline";
  return "under_minimum";
}

export function underMinimumText(games: number): string {
  return `${formatGames(games)}, not enough to rank`;
}

// True when the API has no computed rows for this player (all four
// conditions come back as 0-game placeholders).
export function hasNoSplits(data: PlayerWeatherSplits): boolean {
  return data.seasonFrom === null || data.splits.every((split) => split.games === 0);
}

export function findSplit(data: PlayerWeatherSplits, condition: WeatherCondition): WeatherSplit | undefined {
  return data.splits.find((split) => split.condition === condition);
}
