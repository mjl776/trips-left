export type DarkHorsePlayer = {
  playerId: string;
  fullName: string;
  position: string;
  team: string | null;
  stat: EpaStat;
  value: number;
  leagueThreshold: number;
  positionRank: number | null;
  positionPlayerCount: number;
  percentile: number | null;
};
export type EpaStat = 'passing_epa' | 'rushing_epa' | 'receiving_epa';

export type LineupInsights = {
  rosterId: string;
  leagueId: string;
  season: number;
  bestPlayer: RosterPlayerScore | null;
  worstPlayer: RosterPlayerScore | null;
  darkHorse: DarkHorsePlayer | null;
};

export type RosterPlayerScore = {
  playerId: string;
  fullName: string;
  position: string;
  team: string | null;
  totalPoints: number;
};

// Mirrors RANKABLE_STATS / PlayerStatRank in backend/src/player/player.models.ts
export type RankableStat = "passingAirYards" | "receivingAirYards" | "targetShare" | "wopr" | "passingCpoe";

export type PlayerStatRank = {
  playerId: string;
  fullName: string;
  position: string;
  team: string | null;
  season: number;
  stat: RankableStat;
  value: number | null;
  gamesCounted: number;
  positionRank: number | null;
  positionPlayerCount: number;
};

// Mirrors backend/src/weather/weather.models.ts (weather splits).
export type WeatherCondition = "hot" | "cold" | "normal" | "indoor";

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
