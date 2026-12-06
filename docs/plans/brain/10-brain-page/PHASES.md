# KK Brain brain page — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phase 13 (git push of the page) is run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Tab phases 3-10 each own one file under `js/admin/brain/` and do not edit `pages/admin/brain.html` or `page_inserts/admin-nav.html`. The shell (phase 2) already includes their script tags.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | - | solo | Require plans 05 and 09 Done (`brain_decisions`, `brain_settings`, `brainLog.ts`, `settings_update`). Record real columns for notifications, decisions, act log, and settings. Record whether score, experiment, and revive tables exist. Record `fetchOrderKpis` in `js/admin/lineItemsOrders/api.js` (view `v_order_summary_plus`, unfiltered profit re-sum limited to 500). Mark indexes Active | README Phase 1 findings list columns and which tabs must degrade; indexes Active; phase 1 Done | Promote if 05 or 09 is not Done; invent columns; edit the Orders page |
| 2 | Shell and nav link | Not started | 1 | solo | Add `pages/admin/brain.html` on the reviews.html pattern (`kkAdminNavMount`, Tailwind, viewport, manifest, admin auth). Eight tab buttons and empty panels: Today, Decisions, Experiments, Scores, Revive, Acts, Gate, Usage. Script tags for the eight modules plus a shared `js/admin/brain/empty.js` helper. Add a Brain link in both the desktop and mobile lists in `page_inserts/admin-nav.html`. Do not remove other links | Page and both nav links exist; `node --check` not required for HTML; tags balance; phase 2 Done | Edit `adminNav.js`; deploy; push; call an act endpoint |
| 3 | Today tab | Not started | 2 | U | Fill `js/admin/brain/today.js` only. Read `brain_notifications` for the current America/New_York date, open items first. Dismiss uses the existing admin update policy. Missing table shows the empty state, no throw | `node --check` passes; empty state path exists; phase 3 Done | Edit `brain.html` or the nav; change bell code in `adminNav.js` |
| 4 | Decisions tab | Not started | 2 | U | Fill `js/admin/brain/decisions.js` only. List `brain_decisions` with the columns phase 1 recorded (status, lever, sku, rationale). Filters are client-side. Missing table degrades | `node --check` passes; phase 4 Done | Invent columns; edit other tab files |
| 5 | Experiments tab | Not started | 2 | U | Fill `js/admin/brain/experiments.js` only. If phase 1 found no experiments table, render "Waits on plan 07" and do not query. If it exists, list one row per active experiment using recorded columns | `node --check` passes; degrade path exists; phase 5 Done | Create the experiments table; edit other tab files |
| 6 | Scores tab | Not started | 2 | U | Fill `js/admin/brain/scores.js` only. Heat list from the scores table phase 1 named, or "Waits on plan 06". Do-not-list rows stay visible as excluded, never as a marketplace action | `node --check` passes; phase 6 Done | Compute new scores; edit sensors |
| 7 | Revive tab | Not started | 2 | U | Fill `js/admin/brain/revive.js` only. Board from the revive table phase 1 named, or "Waits on plan 08". No end-listing button | `node --check` passes; phase 7 Done | End a listing; edit other tab files |
| 8 | Acts and Undo tab | Not started | 2 | U | Fill `js/admin/brain/acts.js` only. Read `brain_act_log` (hide `previewed`). Undo calls existing `brain-safe-act` `mode:"undo"` and shows the refusal in plain words. This phase must not click Undo against live data | `node --check` passes; phase 8 Done | Call eBay; invoke undo while building; edit `brain-safe-act` |
| 9 | Gate and profit tab | Not started | 2 | U | Fill `js/admin/brain/gate.js` only. Call `fetchOrderKpis` for the trailing 30 days and show `profit_cents` against $100 / $150 / $200. Note tools are not subtracted. If the unfiltered path returns 500 rows, show the undercount warning from PROFIT-SOT. eBay slice uses the platform-filtered path. No second formula | `node --check` passes; the tab imports the Orders helper; phase 9 Done | Recompute profit another way; write orders |
| 10 | Usage and settings tab | Not started | 2 | U | Fill `js/admin/brain/usage.js` only. Read `brain_settings` (admin select). Save via `brain-safe-act` `settings_update`: kill switch, per-act flags, caps, `usage_week_pct`. Show heavy-paused when the number is null or >= 70. This phase must not save against live | `node --check` passes; phase 10 Done | Flip the live switch; deploy; edit the governor |
| 11 | Mobile and PWA pass | Not started | 3, 4, 5, 6, 7, 8, 9, 10 | solo | In `brain.html` only, fix overflow, 44px targets, and 16px inputs for a phone width. Confirm the manifest link and viewport match reviews.html. Click through each tab locally, including a missing-table degrade. Operator browser is Edge. Write what you clicked in the README | README has the click-through note; layout fixes are in `brain.html`; phase 11 Done | Push; flip settings; call undo; edit tab modules unless a tab is unusable on a phone, and then only that file |
| 12 | Page runbook | Not started | 11 | X | Write `RUNBOOK.md`: how to open the page, what each tab reads, the 500-row profit warning, and which plans fill the degrading tabs | Runbook exists; phase 12 Done | Push; change queries |
| 13 | Ship the page | Not started | 11, 12 | solo | Auto, owner go: commit and push only the Brain page, the eight tab modules, the empty helper, and the nav link. Confirm the live admin nav shows Brain and the page loads signed out to login | Those files are on main; page loads; phase 13 Done | Push unrelated files; run an act |
| 14 | Indexes + plan close | Not started | 13 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row | All four statuses are Done (date); phase 14 Done | Mark Done if the page was not pushed; start plan 11 code |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 3 Today | Phase 4 Decisions | Phase 5 Experiments |
| Phase 6 Scores | Phase 7 Revive | Phase 8 Acts |
| Phase 9 Gate | Phase 10 Usage | (wait) |

**Solo:** 1, 2, 11, 13, 14

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
