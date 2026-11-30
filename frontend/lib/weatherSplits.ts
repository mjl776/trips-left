import { WEATHER_POSITIONS } from "@/constants";
import { API_BASE_URL } from "@/lib/api";
import type { PlayerWeatherSplits } from "@/types/PlayerTypes";

// Weather splits cover QB/RB/WR/TE/K only. The backend 400s for DEF, so
// callers should skip the request (and hide the section) when this is false.
export function hasWeatherSplits(position: string): boolean {
  return WEATHER_POSITIONS.includes(position);
}

// Fetches one player's pooled weather splits (see
// documentation/weather-splits/weather-splits-prd.md). Loaded separately from
// view-player so a slow or failed request never blocks the rest of the card:
// any failure (non-ok response or network error) resolves to null, which the
// UI renders as its inline error state.
export async function fetchPlayerWeatherSplits(playerId: string): Promise<PlayerWeatherSplits | null> {
  try {
    const params = new URLSearchParams({ playerId });
    const response = await fetch(`${API_BASE_URL}/player-weather-splits?${params}`);
    if (!response.ok) return null;

    return (await response.json()) as PlayerWeatherSplits;
  } catch {
    return null;
  }
}
