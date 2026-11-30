"use client";

import { FC, ReactNode, useId, useState } from "react";
import styles from "./page.module.css";
import Skeleton from "@/components/Skeleton";
import type { LineupInsights } from "@/types/PlayerTypes";
import { formatOrdinal } from "@/lib/formatOrdinal";

export type InsightsStatus = "loading" | "ready" | "error";

type LineupInsightsPanelProps = {
  insights: LineupInsights | null;
  season: number;
  // Defaults to "ready" so static callers (and existing tests) keep today's rendering.
  status?: InsightsStatus;
  onRetry?: () => void;
};

// The four collapsible sections. At most one is open at a time.
type Section = "best" | "worst" | "dark" | "how";
type Tone = "highlight" | "magenta" | "cyan";

const TONE_CARD: Record<Tone, string> = {
  highlight: styles.highlightCard,
  magenta: styles.magentaCard,
  cyan: styles.cyanCard,
};

const EPA_LABELS: Record<string, string> = {
  passing_epa: "passing EPA",
  rushing_epa: "rushing EPA",
  receiving_epa: "receiving EPA",
};

const Sign: FC<{ open: boolean }> = ({ open }) => (
  <span className={styles.sign} aria-hidden="true">
    {open ? "−" : "+"}
  </span>
);

// Placeholder lines are sized to each verdict's real detail copy, so the open
// body is roughly the same height before and after data lands.
const LOADING_ROWS = [
  { section: "best", label: "BEST PLAYER", tone: "highlight", nameWidth: "62%", lines: ["100%", "58%"] },
  { section: "worst", label: "WORST PLAYER", tone: "magenta", nameWidth: "58%", lines: ["100%", "100%", "100%", "44%"] },
  { section: "dark", label: "DARK HORSE", tone: "cyan", nameWidth: "48%", lines: ["100%", "70%"], hasBar: true },
] as const;

// Loading mirrors the collapsed layout and keeps whichever section is open
// expanded, so a reload after a mutation doesn't flip the open card.
const LoadingCards: FC<{ open: Section | null }> = ({ open }) => (
  <div className={styles.cards} aria-busy="true">
    <span className={styles.visuallyHidden}>Loading…</span>
    {LOADING_ROWS.map((row) => (
      <div key={row.label} className={styles.card}>
        <div className={styles.cardHead}>
          <div className={styles.cardTop}>
            <span className={`${styles.cardTag} ${styles[row.tone]}`}>{row.label}</span>
            <Skeleton width="3rem" height="0.9375rem" />
          </div>
          <div className={styles.nameRow}>
            <Skeleton width={row.nameWidth} height="1.0625rem" />
          </div>
        </div>
        {open === row.section && (
          <div className={styles.cardBody}>
            <div className={styles.skeletonLines}>
              {row.lines.map((width, i) => (
                <Skeleton key={i} width={width} height="0.75rem" />
              ))}
            </div>
            {"hasBar" in row && (
              <>
                <Skeleton width="100%" height="0.25rem" radius="round" className={styles.skeletonBar} />
                <Skeleton width="70%" height="0.6875rem" className={styles.skeletonRank} />
              </>
            )}
          </div>
        )}
      </div>
    ))}
  </div>
);

type VerdictCardProps = {
  tag: string;
  tone: Tone;
  filled: { value: string; name: string } | null;
  emptyCopy: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
};

// A filled verdict is a disclosure: the header is a button, the detail stays in
// the DOM with `hidden`. An empty verdict is a static neutral card with no toggle.
const VerdictCard: FC<VerdictCardProps> = ({ tag, tone, filled, emptyCopy, open, onToggle, children }) => {
  const bodyId = useId();
  const tagNode = <span className={`${styles.cardTag} ${styles[tone]}`}>{tag}</span>;

  if (!filled) {
    return (
      <div className={styles.card}>
        <div className={styles.cardHead}>
          <div className={styles.cardTop}>{tagNode}</div>
        </div>
        <div className={styles.cardBody}>
          <div className={styles.cardEmpty}>{emptyCopy}</div>
        </div>
      </div>
    );
  }

  // The {" "} nodes render nothing inside the flex rows but keep the button's
  // accessible name readable ("BEST PLAYER 289.4 Justin Jefferson").
  return (
    <div className={`${styles.card} ${TONE_CARD[tone]}`}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        <span className={styles.cardTop}>
          {tagNode}{" "}
          <span className={`${styles.cardValue} ${styles[tone]}`}>{filled.value}</span>
        </span>{" "}
        <span className={styles.nameRow}>
          <span className={styles.cardName}>{filled.name}</span>
          <Sign open={open} />
        </span>
      </button>
      <div id={bodyId} className={styles.cardBody} hidden={!open}>
        {children}
      </div>
    </div>
  );
};

const ScoringDisclosure: FC<{ season: number; open: boolean; onToggle: () => void }> = ({
  season,
  open,
  onToggle,
}) => {
  const bodyId = useId();
  return (
    <div className={styles.how}>
      <button
        type="button"
        className={styles.howTrigger}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        How points are scored <Sign open={open} />
      </button>
      <p id={bodyId} className={styles.howBody} hidden={!open}>
        {`Points are realized ${season} totals recomputed under this league's scoring settings, not a forward projection. ` +
          "Kickers and defenses are scored, but they have no advanced metrics, so they never get a stat rank or a dark-horse pick."}
      </p>
    </div>
  );
};

const LineupInsightsPanel: FC<LineupInsightsPanelProps> = ({ insights, season, status = "ready", onRetry }) => {
  const best = insights?.bestPlayer ?? null;
  const worst = insights?.worstPlayer ?? null;
  const darkHorse = insights?.darkHorse ?? null;

  // undefined = the user hasn't chosen yet, so the default applies. It's
  // derived on every render rather than captured in useState, so it still
  // holds when insights arrive after a loading state.
  const [choice, setChoice] = useState<Section | null | undefined>(undefined);

  const available: Record<Section, boolean> = { best: !!best, worst: !!worst, dark: !!darkHorse, how: true };
  let open: Section | null;
  if (choice === undefined) {
    if (status === "loading") open = "dark";
    else if (status === "ready") open = darkHorse ? "dark" : best ? "best" : null;
    else open = null;
  } else if (choice !== null && status === "ready" && !available[choice]) {
    // The chosen verdict went null: nothing open.
    open = null;
  } else {
    open = choice;
  }

  const toggle = (section: Section) => setChoice(open === section ? null : section);
  const scoring = <ScoringDisclosure season={season} open={open === "how"} onToggle={() => toggle("how")} />;

  if (status !== "ready") {
    return (
      <div className={styles.sidebar}>
        <div className={styles.panel}>
          <div className={styles.microLabel}>LINEUP INSIGHTS</div>
          {status === "loading" ? (
            <LoadingCards open={open} />
          ) : (
            <div className={styles.errorCard} role="alert">
              <div className={styles.errorTitle}>Couldn&apos;t load insights.</div>
              <div className={styles.errorBody}>
                Best, worst and dark horse need the scored roster. Your lineup above is unaffected.
              </div>
              <button type="button" className={styles.retryButton} onClick={onRetry}>
                RETRY
              </button>
            </div>
          )}
          {scoring}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.sidebar}>
      <div className={styles.panel}>
        <div className={styles.microLabel}>LINEUP INSIGHTS</div>
        <div className={styles.cards}>
          <VerdictCard
            tag="BEST PLAYER"
            tone="highlight"
            filled={best && { value: best.totalPoints.toFixed(1), name: best.fullName }}
            emptyCopy="No players rostered yet."
            open={open === "best"}
            onToggle={() => toggle("best")}
          >
            {/* One template string so the year and "under" can't lose their space. */}
            <div className={styles.cardDetail}>
              {`Most fantasy points on your roster in ${season} under this league's scoring.`}
            </div>
          </VerdictCard>

          <VerdictCard
            tag="WORST PLAYER"
            tone="magenta"
            filled={worst && { value: worst.totalPoints.toFixed(1), name: worst.fullName }}
            emptyCopy="Needs at least two rostered players outside K and DEF before a worst player can be named."
            open={open === "worst"}
            onToggle={() => toggle("worst")}
          >
            <div className={styles.cardDetail}>
              Lowest scorer on the roster. Kickers and defenses are excluded from this verdict — they aren&apos;t
              primary contributors to a team&apos;s ability to win games.
            </div>
          </VerdictCard>

          <VerdictCard
            tag="DARK HORSE"
            tone="cyan"
            filled={darkHorse && { value: darkHorse.value.toFixed(1), name: darkHorse.fullName }}
            emptyCopy="No rostered QB, RB, WR, or TE outside your best player currently clears the top-20% EPA cutoff for his position."
            open={open === "dark"}
            onToggle={() => toggle("dark")}
          >
            {darkHorse && (
              <>
                <div className={styles.cardDetail}>
                  Season {EPA_LABELS[darkHorse.stat] ?? darkHorse.stat} of {darkHorse.value.toFixed(1)} clears the
                  top-20% cutoff of {darkHorse.leagueThreshold.toFixed(1)} for {darkHorse.position}s.
                </div>
                {darkHorse.percentile !== null && (
                  <>
                    <div className={styles.barTrack}>
                      <div className={styles.barFill} style={{ width: `${Math.round(darkHorse.percentile)}%` }} />
                    </div>
                    <div className={styles.barLabel}>
                      {darkHorse.position} RANK #{darkHorse.positionRank ?? "—"} OF {darkHorse.positionPlayerCount} ·{" "}
                      {formatOrdinal(darkHorse.percentile).toUpperCase()} PERCENTILE
                    </div>
                  </>
                )}
              </>
            )}
          </VerdictCard>
        </div>
        {scoring}
      </div>
    </div>
  );
};

export default LineupInsightsPanel;
