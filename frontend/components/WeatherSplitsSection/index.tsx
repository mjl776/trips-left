import { FC, ReactNode, useId } from "react";
import styles from "./page.module.css";
import type { PlayerWeatherSplits, WeatherCondition, WeatherSplit } from "@/types/PlayerTypes";
import { formatOrdinal } from "@/lib/formatOrdinal";
import { hasWeatherSplits } from "@/lib/weatherSplits";
import {
    WEATHER_CONDITION_LABELS,
    findSplit,
    formatGames,
    formatNumber,
    formatSigned,
    hasNoSplits,
    isKicker,
    percentileFor,
    positionPlural,
    rankedPanelState,
    underMinimumText,
} from "@/lib/weatherSplitsDisplay";

export type WeatherSplitsStatus = "loading" | "error" | "ready";

type WeatherSplitsSectionProps = {
    position: string;
    status: WeatherSplitsStatus;
    data: PlayerWeatherSplits | null;
    onRetry: () => void;
};

// Weather Splits section of IndividualPlayerCardOverlay, layout B ("Extremes
// first"): Hot and Cold panels side by side, then a Normal + Indoor baseline
// box. Presentational only; the overlay owns the fetch. See
// documentation/weather-splits/.
const WeatherSplitsSection: FC<WeatherSplitsSectionProps> = ({ position, status, data, onRetry }) => {
    const headingId = useId();
    if (!hasWeatherSplits(position)) return null;

    // The window is per player (their first season to the latest), so the
    // years only show once the response has them; loading, error and
    // no-splits states show the bare title rather than a guess.
    const hasWindow = data?.seasonFrom != null && data.seasonTo != null;

    return (
        <section className={styles.section} aria-labelledby={headingId}>
            <h3 id={headingId} className={styles.sectionHeader}>
                {hasWindow ? `WEATHER SPLITS · ${data.seasonFrom}–${data.seasonTo}` : "WEATHER SPLITS"}
            </h3>
            {status === "loading" && <LoadingState />}
            {status === "error" && <ErrorState onRetry={onRetry} />}
            {status === "ready" && data && (
                hasNoSplits(data)
                    ? <div className={styles.messageCard}>No weather splits for this player yet.</div>
                    : <Splits data={data} position={position} />
            )}
        </section>
    );
};

const Splits: FC<{ data: PlayerWeatherSplits; position: string }> = ({ data, position }) => {
    const kicker = isKicker(position);
    return (
        <>
            <div className={styles.panels}>
                {(["hot", "cold"] as const).map((condition) => (
                    <RankedPanel key={condition} condition={condition} split={findSplit(data, condition)} position={position} />
                ))}
            </div>

            <div className={styles.baselineBox}>
                <div className={styles.baselineLabel}>{kicker ? "BASELINE" : "BASELINE · PER GAME"}</div>
                {(["normal", "indoor"] as const).map((condition) => (
                    <BaselineRow key={condition} condition={condition} split={findSplit(data, condition)} kicker={kicker} />
                ))}
            </div>

            <p className={styles.footnote}>
                Baseline is Normal and Indoor combined. A higher percentile means he holds up better than other {positionPlural(position)}.
            </p>
        </>
    );
};

const RankedPanel: FC<{ condition: WeatherCondition; split: WeatherSplit | undefined; position: string }> = ({ condition, split, position }) => {
    const label = WEATHER_CONDITION_LABELS[condition];
    const games = split?.games ?? 0;
    const state = split ? rankedPanelState(split, position) : "no_games";
    const kicker = isKicker(position);

    return (
        <div className={styles.panel} data-condition={condition} data-state={state}>
            <div>
                <div className={styles.panelName}>{label.name}</div>
                <div className={styles.subtitle}>
                    {label.temperature}{games > 0 && ` · ${formatGames(games)}`}
                </div>
            </div>

            {state === "no_games" && <div className={styles.noGames}>No games</div>}
            {state === "no_attempts" && <div className={styles.slotMessage}>No attempts</div>}
            {state === "no_baseline" && <div className={styles.slotMessage}>No baseline games to compare</div>}
            {state === "under_minimum" && <div className={styles.slotMessage}>{underMinimumText(games)}</div>}
            {state === "ranked" && split && <Percentile value={percentileFor(split, position)!} />}

            {split && state !== "no_games" && state !== "no_attempts" && (
                <div className={styles.stats}>
                    {kicker ? (
                        <Stat
                            label={`FG% (${split.fgAttempts} ATT.)`}
                            value={split.fgPct === null ? "—" : `${formatNumber(split.fgPct)}%`}
                            delta={split.deltaFgPct === null ? null : `${formatSigned(split.deltaFgPct)} pts vs baseline`}
                        />
                    ) : (
                        <>
                            <Stat
                                label="YDS / GAME"
                                value={split.avgYards === null ? "—" : formatNumber(split.avgYards)}
                                delta={split.deltaYards === null ? null : `${formatSigned(split.deltaYards)} yds vs baseline`}
                            />
                            <Stat
                                label="EPA / GAME"
                                value={split.avgEpa === null ? "—" : formatSigned(split.avgEpa)}
                                delta={split.deltaEpa === null ? null : `${formatSigned(split.deltaEpa)} EPA vs baseline`}
                            />
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

const Percentile: FC<{ value: number }> = ({ value }) => {
    const clamped = Math.min(100, Math.max(0, value));
    return (
        <div className={styles.percentileBlock}>
            <div className={styles.percentileLine}>
                <span className={styles.percentileValue}>{formatOrdinal(clamped)}</span>
                <span className={styles.percentileWord}>percentile</span>
            </div>
            <div className={styles.barTrack} aria-hidden="true">
                <div className={styles.barFill} style={{ width: `${clamped}%` }} />
            </div>
        </div>
    );
};

const Stat: FC<{ label: string; value: string; delta: string | null }> = ({ label, value, delta }) => (
    <div>
        <div className={styles.statLabel}>{label}</div>
        <div className={styles.statValue}>{value}</div>
        {delta && <div className={styles.statDelta}>{delta}</div>}
    </div>
);

const BaselineRow: FC<{ condition: WeatherCondition; split: WeatherSplit | undefined; kicker: boolean }> = ({ condition, split, kicker }) => {
    const label = WEATHER_CONDITION_LABELS[condition];
    const games = split?.games ?? 0;

    let values: ReactNode;
    if (!split || games === 0) {
        values = <span className={styles.rowMessage}>No games</span>;
    } else if (kicker) {
        values = split.fgPct === null
            ? <span className={styles.rowMessage}>No attempts</span>
            : <Value number={`${formatNumber(split.fgPct)}%`} unit={`FG · ${split.fgAttempts} att.`} />;
    } else {
        values = <>
            <Value number={split.avgYards === null ? "—" : formatNumber(split.avgYards)} unit="yds" />
            <Value number={split.avgEpa === null ? "—" : formatSigned(split.avgEpa)} unit="EPA" />
        </>;
    }

    return (
        <div className={styles.baselineRow} data-condition={condition}>
            <div className={styles.rowLabel}>
                <div className={styles.rowName}>{label.name}</div>
                <div className={styles.subtitle}>
                    {label.temperature}{games > 0 && ` · ${formatGames(games)}`}
                </div>
            </div>
            <div className={styles.rowValues}>{values}</div>
        </div>
    );
};

const Value: FC<{ number: string; unit: string }> = ({ number, unit }) => (
    <span className={styles.value}>
        <span className={styles.valueNumber}>{number}</span>
        <span className={styles.valueUnit}>{unit}</span>
    </span>
);

// Static blocks, no shimmer (the shared Skeleton shimmers, which the handoff
// rules out here). One status announcement for the whole section.
const LoadingState: FC = () => (
    <div role="status" aria-label="Loading weather splits">
        <div className={styles.skeletonPanels} aria-hidden="true">
            {[0, 1].map((i) => (
                <div key={i} className={styles.skeletonPanel}>
                    <span className={styles.block} style={{ width: "40%", height: "0.75rem" }} />
                    <span className={styles.block} style={{ width: "55%", height: "1.5rem" }} />
                    <span className={styles.block} style={{ width: "100%", height: "4px" }} />
                    <span className={styles.block} style={{ width: "70%", height: "2.25rem" }} />
                    <span className={styles.block} style={{ width: "70%", height: "2.25rem" }} />
                </div>
            ))}
        </div>
        <span className={`${styles.block} ${styles.skeletonBaseline}`} aria-hidden="true" />
    </div>
);

const ErrorState: FC<{ onRetry: () => void }> = ({ onRetry }) => (
    <div className={styles.messageCard}>
        <div className={styles.errorTitle}>Couldn&apos;t load weather splits.</div>
        <div className={styles.errorBody}>The rest of this player&apos;s card is unaffected.</div>
        <button type="button" className={styles.retryButton} onClick={onRetry}>Try again</button>
    </div>
);

export default WeatherSplitsSection;
