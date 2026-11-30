# Trips Left — repo-wide instructions

Area-specific instructions live in `frontend/CLAUDE.md`, `backend/CLAUDE.md` and
`simulation-service/CLAUDE.md`.

## Feature docs

Each feature gets a folder under `documentation/<feature>/`.

- **PRD:** `documentation/<feature>/<feature>-prd.md`. Written for engineers:
  data, schema, architecture, build order, verification.
- **Design brief:** `documentation/<feature>/<feature>-design-brief.md`.
  **Required for every feature with user-facing frontend changes** (a new
  screen, section, component, state or visible copy). Write it in the same
  change as the PRD, and update it whenever a PRD decision changes what the
  user sees. Backend-only, data-only and infra features don't need one.

The design brief is pasted into Claude Design, which already has the Trips Left
design system and existing components. So the brief:

- Describes only what's new or changed, not the whole app or the design system.
- Leaves out implementation details (tables, endpoints, file paths, scripts).
- Covers every state to design: full data, empty, loading, error, partial or
  under-threshold data, and any role or position where the UI is hidden.
- Repeats product rules the design system may not encode (e.g. magenta only for
  worst player and drop actions, never for low scores).
- Includes realistic sample data that is labeled as illustrative and
  internally consistent.
- Fits on about one page.

Start from `documentation/templates/design-brief-template.md`. See
`documentation/weather-splits/weather-splits-design-brief.md` for a finished
example.
