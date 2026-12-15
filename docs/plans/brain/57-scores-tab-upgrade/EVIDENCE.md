# Plan 57 Evidence — Performance tab

**Status:** Final (phase 6, 2026-12-14).

## Phase 5 — soft refresh, 390px polish, selftest

| Check | Result |
|---|---|
| `node scripts/brain/57-scores-tab-upgrade-selftest.mjs` | Exit 0, 38 checks (worst-first, excluded hidden, 30/90/All windows, marker shapes, same-day hexagon combine, Walmart/TikTok disabled, soft refresh) |
| `node --check js/admin/brain/scores.js` | Exit 0 |
| `node scripts/brain/56-brain-activity-log-ui-selftest.mjs` | Exit 0 (no regression) |

### Soft refresh

- `scores.js` starts `startSoftRefresh` (plan 56 `brainSoftRefresh.js`, 30s) on mount.
- Runs only while `#performance` is the open Brain tab and the browser tab is visible; catches up on `visibilitychange`.
- Re-reads `v_brain_sku_scores_heat` + `v_brain_experiments_active`; thumbs only for SKUs not seen before. No AI, no reload, no SQL view.
- Keeps platform focus, sort, search, Show excluded, the open row (experiments/proposals reloaded) and the chart window.
- Skipped while an Approve/Deny is loading or in preview. A failed or empty read keeps the last good rows.

### 390px polish

- Broken thumbnail URLs swap to the same "No img" placeholder (capture-phase error listener, no inline handlers).
- Long SKU/name already truncate in the collapsed row (`min-w-0` + `truncate`, full name in `title`); testing cue collapses to a dot under `sm`.
- Loading / error / no-scores states use the existing `renderEmpty` copy.

## Phase 6 — runbook, scoped push, close (2026-12-14)

| Check | Result |
|---|---|
| `node scripts/brain/57-scores-tab-upgrade-selftest.mjs` | Exit 0, 38 checks |
| `node scripts/brain/56-brain-activity-log-ui-selftest.mjs` | Exit 0, 33 checks (`#scores` -> performance) |
| `node --check js/admin/brain/*.js` | All exit 0 |
| Base | Temp worktree HEAD = `origin/main` (8685555) before push; fast-forward only, no force |
| `RUNBOOK.md` | Written: rename, sorts, Show excluded, chips, marker legend, Approve rules, Activity jump, 30s refresh, rollback |

### Desktop

- Tab button reads **Performance**; `#scores` and `#performance` both open the panel (selftest + `tabs.js`).
- Collapsed rows: thumb, SKU/name, primary score + delta, testing cue; worst first; excluded hidden with count in the summary line.
- Open row: experiments + pending proposals (Approve/Deny only where a confirm step exists), chart with 30/90/All chips, score + units lines, shaped markers + legend; marker click jumps to Activity (SKU + day).

### 390px

- Rows truncate long SKU/name (`min-w-0` + `truncate`, full name in `title`); testing cue collapses to a dot under `sm`.
- Chart is a responsive SVG (viewBox), chips wrap; Approve/Deny are 44px targets.
- Note: verified from code, selftests and the live-served files. Image captures were not taken because `brain.html` needs an admin sign-in; Justin can eyeball it on his phone at `#performance`.

### Scope pushed

Performance/scores modules (`scores.js`, `performance*.js`, `brainJump.js`), `activity.js` (focus hook), `index.js`, `tabs.js`, `brain.html`, plan 56 + 57 selftests, plan 57 docs (README, PHASES, PROMPTS, RUNBOOK, EVIDENCE), brain README, plans README, roadmap. No SQL, no edge deploy, no products.html / listingDraft.js.
