// Weather splits. See documentation/weather-splits/weather-splits-prd.md.
// Response types are mirrored in frontend/types/PlayerTypes.ts; keep in sync.

// Conditions a split can be in, in display order. game_weather also has
// 'unknown', which is left out of every split.
export const WEATHER_CONDITIONS = ['hot', 'cold', 'normal', 'indoor'] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];

// Normal + Indoor games make up each player's no-extreme-weather baseline.
export const BASELINE_CONDITIONS: readonly WeatherCondition[] = [
  'normal',
  'indoor',
];
// Only these get percentiles; Normal/Indoor deltas are ~0 by construction.
export const RANKED_CONDITIONS: readonly WeatherCondition[] = ['hot', 'cold'];

export const WEATHER_POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K'] as const;
export type WeatherPosition = (typeof WEATHER_POSITIONS)[number];

// Earliest season pulled into the splits. Each player's own window starts at
// their first season with a matched game on or after this, so a long career
// is pooled back to its start. Every active offensive player debuted in 2005
// or later.
export const WEATHER_SEASON_FROM = 2005;
export const DEFAULT_MIN_WEATHER_GAMES = 3;

export type PlayerWeatherSplitsQuery = {
  playerId?: string;
};

export type WeatherBaseline = {
  games: number;
  avgYards: number | null;
  avgEpa: number | null;
  fgPct: number | null;
};

// One condition's row. Yards/EPA fields are null for kickers and FG fields
// are null for everyone else. fgPct is 0-100 and deltaFgPct is in percentage
// points. *DeltaPct fields are position percentiles (0-100), set only for
// hot/cold with enough games; null + games > 0 means "not enough to rank".
export type WeatherSplit = {
  condition: WeatherCondition;
  games: number;
  avgYards: number | null;
  avgEpa: number | null;
  fgAttempts: number | null;
  fgPct: number | null;
  deltaYards: number | null;
  deltaEpa: number | null;
  deltaFgPct: number | null;
  yardsDeltaPct: number | null;
  epaDeltaPct: number | null;
  fgPctDeltaPct: number | null;
};

export type PlayerWeatherSplits = {
  playerId: string;
  fullName: string;
  position: string;
  // Null when no splits have been computed for this player yet.
  seasonFrom: number | null;
  seasonTo: number | null;
  computedAt: string | null;
  baseline: WeatherBaseline | null;
  // Always one entry per WEATHER_CONDITIONS, in that order.
  splits: WeatherSplit[];
};
