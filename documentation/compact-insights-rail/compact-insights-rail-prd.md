# Compact insights rail (view lineup)

## Problem
Measured on production (2026-11-30, 1511x772 viewport):
- `.sidebar` is 747px tall and sticky at `top: 6rem`, so it needs 843px. Its bottom 71px stays off-screen for most of the scroll.
- At the end of the page the layout container runs out and the column slides under the sticky nav (sidebar top reaches -84px).

## Goal
The whole rail is visible while scrolling and never slides under the nav on a 772px-tall viewport. No nested scroll area.

## Scope
- `frontend/components/LineupInsightsPanel/` (`index.tsx`, `page.module.css`, `index.test.tsx`)
- `frontend/components/ViewLineupPanel/index.test.tsx` only if assertions need it
- No backend, data, prop or route changes. `CreateLineupSlotsPanel`'s sidebar is out of scope.

## Behavior
1. Each filled verdict card shows its tag, value and player name. Detail copy (and the dark horse bar and rank label) is collapsible.
2. At most one section is open at a time, counting the scoring disclosure. Clicking the open one closes it.
3. Default open: dark horse if present, otherwise best player, otherwise nothing. This must also hold when insights arrive after a loading state, so don't capture the default in `useState` before data exists. A user's choice survives re-renders; if the chosen verdict becomes null, fall back to nothing open.
8. Loading mirrors the open section, so a reload after a mutation doesn't flip which card is expanded. Before the user has chosen (first load), assume dark horse is open, since the data isn't there yet to apply the fallback. Once they have chosen, open placeholders under their chosen verdict, or under none if they closed everything or opened the scoring disclosure. If the data then shows that verdict is null, it collapses as in rule 3. That's a real change in content, not a loading artifact.
4. The footnote becomes a disclosure labelled `How points are scored`, inside `.panel` under the cards, closed by default. Same text. Available in loading, ready and error states.
5. Empty verdicts are not collapsible: tag plus the existing empty copy, neutral card.
6. Trigger: a real `<button type="button">` covering the card header (tag, value, name), with `aria-expanded` and `aria-controls` (ids from `useId`). `+` when closed, `−` (U+2212) when open, `aria-hidden`.
7. Keep collapsed content in the DOM with the `hidden` attribute. Make sure no CSS `display` rule overrides `hidden`.

## Styling (CSS module, existing variables only)
- Panel padding `1.125rem`; card gap `0.5rem`; card header padding `0.8125rem 1rem`; open body padding `0 1rem 0.875rem`; microlabel to cards `0.875rem`.
- Keep verdict colors, tints, rings, type sizes and the Orbitron values as they are.
- Hover on a trigger: card border goes to 60% of its verdict color, `0.15s ease`. No height animation (repo rule: no layout animation).
- Keep the global `:focus-visible` outline.

## Sticky rules
- Keep `position: sticky; top: 6rem` on desktop.
- Set `position: static` when the viewport is shorter than `43rem`, and when the sidebar has wrapped below `.main`. Work out the wrap breakpoint from the real layout (flex bases 34rem + 20rem + 1.375rem gap, plus page padding) and verify it in a browser.
- Do not add `overflow` or `max-height` to the rail.

## Related copy bug
The Best Player card renders `2026under` on production although the JSX has a space. Build that sentence as one template string, then confirm in `npm run build && npm start`, not only in tests.

## Tests
- `cardOf` in the panel test assumes tag -> parent -> parent is the card. Update it if the markup changes.
- The loading test expects 13 skeletons. Loading should mirror the new layout (three collapsed rows, with the open section's body expanded, per rule 8) to avoid a jump. Each row has a value and a name skeleton (6). The open body adds placeholders sized to its real copy: best 2 lines; worst 4 lines; dark horse 2 lines + bar + rank line. So the first load (dark horse open) has 10 skeletons, best open has 8, worst open has 10, and nothing open has 6. Exact heights still vary with text wrapping. The goal is to stop the card flip, not a pixel-perfect match.
- `getByText` still finds `hidden` content, so add visibility assertions.
- Add: default open for each fallback; one-open-at-a-time; click to close; `aria-expanded` tracks state; footnote closed by default and opens; empty verdicts have no button; default applies after loading -> ready; during a reload the placeholders sit under the user's chosen section (none if the scoring disclosure is open) and that choice is still open when data returns.

## Verification
- `npm run lint`, `npm run test:run`, `npm run build` in `frontend/`.
- In a browser at 1511x772: scroll top to bottom with each section open. The rail stays fully visible below the nav. Report the measured rail height; at the end of the page there was room for about 566px.
- Also check 1280x650 and 390x844.
