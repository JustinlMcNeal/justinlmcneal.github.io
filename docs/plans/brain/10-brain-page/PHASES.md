# KK Brain brain page â€” phases

**One-and-done.** Auto-chain starts off until promoted. `**Auto-run-gated:** off` â€” gated phase **13** pushes `main` and waits for Justin's hand dispatch (`WAITING ON OWNER`). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats where the `Parallel` token matches (`A` / `B` / `C`) â€” `next.ps1` batches matching tokens (and Waves membership) because tab files do not overlap. Shared shell / nav / close are `solo`. Phases update `PHASES.md` via `mark-phase.ps1` so parallel chats never overwrite each other.

| Parallel | Meaning |
|---|---|
| `A` | Wave 3: Today + Decisions + Experiments (`today.js`, `decisions.js`, `experiments.js`) |
| `B` | Wave 4: Scores + Revive + Acts (`scores.js`, `revive.js`, `acts.js`) |
| `C` | Wave 5: Gate + Usage (`gate.js`, `usage.js`) |
| `X` | Docs / runbook |
| `solo` | Shell, nav, mobile pass, gated push, close |

Tab phases 3â€“10 each own one file under `js/admin/brain/` and do not edit `brain.html`, `index.js`, `admin-nav.html`, or `adminNav.js`. Phase 2 already includes their script tags / mounts.

## Waves

| Wave | Phases | Why |
|---|---|---|
| Wave 1 | Phase 1 | Gate check (05 + 09 Done), column/view inventory, promote (`solo`) |
| Wave 2 | Phase 2 | Shell, `index.js`, shared helpers, nav links, BELL_THEME_PAGES (`solo`) |
| Wave 3 | Phases 3, 4, 5 | Disjoint tab modules (`Parallel = A`, 3 chats) |
| Wave 4 | Phases 6, 7, 8 | Disjoint tab modules (`Parallel = B`, 3 chats) |
| Wave 5 | Phases 9, 10 | Disjoint tab modules (`Parallel = C`, 2 chats) |
| Wave 6 | Phase 11 | Phone / PWA pass on `brain.html` only (`solo`) |
| Wave 7 | Phase 12 | Runbook (`X`) |
| Wave 8 | Phase 13 | Gated push to `main` (`solo`, owner go â€” Auto-run-gated off) |
| Wave 9 | Phase 14 | Indexes + plan close (`solo`) |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Done (2026-12-07 - 05+09 Done; findings: all 3 optional views live, 500/10k rules, settings_update keys) | - | solo | Require plans **05** and **09** Status start with `Done` (else leave Not started). Record real columns/views: `brain_notifications`, `v_brain_decisions_recent`/`open` + `brain_decisions`, `brain_act_log`, `brain_settings` + `settings_update` body, `fetchOrderKpis` (unfiltered 500 profit re-sum; platform path 10k), and whether `v_brain_sku_scores_heat`, `v_brain_experiments_active`, `v_brain_revive_board` exist. Append `## Phase 1 findings`. Mark indexes Active only if 05+09 Done (set `**Auto-chain:** on`, keep `**Auto-run-gated:** off`) | Findings list columns, degrade tabs, and 500-row rule; indexes Active iff 05+09 Done; phase 1 Done | Promote if 05 or 09 not Done; invent columns; edit Orders KPI code |
| 2 | Shell, nav, bell links | Done (2026-12-07 - brain.html shell, index/client/empty + 8 stubs, nav Brain links, bell health/experiment/revive) | 1 | solo | Add `pages/admin/brain.html` (reviews head + phone CSS; **only** script tags: `index.js` + `pwa.js`). `index.js`: `requireAdmin` â†’ if `!check.ok` redirect login with `?next=`; `initAdminNav('Brain')`; hash tabs for the eight ids; lazy `mount(panel)`. `empty.js` (`renderEmpty`). `client.js`: `escHtml`, `easternDateKey`, `getSb` (alias of `getSupabaseClient`), `isMissingRelation`, `invokeSafeAct` (plain refusals incl. `kill_switch_off`, `settings_unavailable`, `invalid_settings_payload`, `decision_log_failed`, `settings_write_failed`). Stub eight `mount` modules. Brain links after Inventory in both nav lists. `BELL_THEME_PAGES` only: `healthâ†’#usage`, `experimentâ†’#experiments`, `reviveâ†’#revive` | Signed-out hits login with `next`; both nav links exist; `#gate` selects Gate; `node --check` on new JS passes; phase 2 Done | Edit Confirm/Undo; push; call settings_update/undo; fill tab queries; add per-tab script tags |
| 3 | Today tab | Done (2026-12-07) | 2 | A | Fill `today.js` only. ET `created_for_date`, open first, `.limit(200)`. Dismiss â†’ `dismissed_at` only (no Confirm/preview). `isMissingRelation` â†’ waits empty; zero rows â†’ friendly empty. Escape text | `node --check js/admin/brain/today.js` passes; both empty paths present; phase 3 Done | Edit brain.html / nav / other tabs; add Confirm; change bell Confirm/Undo |
| 4 | Decisions tab | Done (2026-12-07 - decisions.js: v_brain_decisions_recent w/ table fallback, status filter, waits/empty) | 2 | A | Fill `decisions.js` only. Prefer `v_brain_decisions_recent` (fallback table + `is_test = false`). Newest first, `.limit(200)`, client status filter. Missing â†’ waits; zero â†’ friendly empty | `node --check` passes; phase 4 Done | Invent columns; edit other tabs |
| 5 | Experiments tab | Done (2026-12-07) | 2 | A | Fill `experiments.js` only. Query `v_brain_experiments_active` (`.limit(200)`) or degrade via `isMissingRelation` â†’ `Waits on plan 07`. No end-listing control | `node --check` passes; runtime degrade path in file; phase 5 Done | Create experiments table; edit other tabs |
| 6 | Scores tab | Done (2026-12-07) | 2 | B | Fill `scores.js` only. `v_brain_sku_scores_heat` ordered `overall_score ASC NULLS LAST` (`.limit(500)`), using exact `*_score/*_state/...` columns from findings. Excluded labeled; zero act buttons. Missing â†’ `Waits on plan 06` | `node --check` passes; phase 6 Done | Invent column names; compute scores; edit sensors |
| 7 | Revive tab | Done (2026-12-07) | 2 | B | Fill `revive.js` only. `v_brain_revive_board` (`.limit(200)`), or `Waits on plan 08`. Use Plan 08 names: `current_step`, `current_lever`, `current_status`, `current_outcome`, `next_action`, `tried_count`, `skipped_count`, `package`. **No** end-listing button | `node --check` passes; phase 7 Done | End a listing; invent a revive table; invent `step`/`lever` aliases; edit other tabs |
| 8 | Acts + Undo tab | Done (2026-12-07 - acts.js: brain_act_log newest 100, previewed hidden, Undo via invokeSafeAct, waits plan 04) | 2 | B | Fill `acts.js` only. `brain_act_log` newest first; hide `previewed`; `.limit(100)`. Undo button only if `applied && act_type !== 'undo' && !undo_of` â†’ `invokeSafeAct({ mode:'undo', act_log_id })`. Do not invoke while building | `node --check` passes; phase 8 Done | Invoke undo live; call eBay; edit `brain-safe-act` |
| 9 | Gate tab | Done (2026-12-07) | 2 | C | Fill `gate.js` only. Import `fetchOrderKpis` (no profit fork). Trailing 30 inclusive ET `YYYY-MM-DD` dates; bars $100/$150/$200; tools note; warn if unfiltered `orders_count > 500`; eBay slice `platform:'ebay'` and warn if that slice `orders_count > 10000` | `node --check` passes; file imports `fetchOrderKpis`; phase 9 Done | Recompute profit; edit Orders api.js; write orders |
| 10 | Usage tab | Done (2026-12-07 - usage.js: brain_settings id=1, heavy-paused/stale, changed-keys-only settings_update, waits plan 09) | 2 | C | Fill `usage.js` only. `SELECT` `brain_settings` id=1. Show kill switch, flags, caps, streak, usage, heavy-paused, usageStale. Save posts **changed keys only** via `settings_update`. Do not save live. Missing â†’ `Waits on plan 09` | `node --check` passes; phase 10 Done | Flip live switch; wipe jsonb maps; deploy; edit governor |
| 11 | Mobile + PWA pass | Done (2026-12-07) | 3, 4, 5, 6, 7, 8, 9, 10 | solo | In `brain.html` only: wrap tabs, â‰¥44px targets, 16px inputs <640px; viewport/manifest match reviews. Edge click-through desktop + ~390px each tab (incl. one degrade). Record note in README. No save / no Undo click | README click-through note present; phase 11 Done | Push; edit tab modules unless a tab is unusable on phone |
| 12 | Page runbook | Done (2026-12-07 - RUNBOOK.md: tabs/sources, 500/10k warnings, settings_update, hashes, bell links, degrade plans) | 11 | X | Write `RUNBOOK.md`: open path, each tab's source view/helper, 500-row warning, degrade plan numbers, settings_update shape, hash list, BELL_THEME_PAGES deep-links | Runbook exists; phase 12 Done | Push; change queries |
| 13 | Ship the page (GATED â€” owner go) | Done (2026-12-08) | 11, 12 | solo | Owner go (Auto-run-gated off): commit + push only `pages/admin/brain.html`, `js/admin/brain/*`, Brain links in `admin-nav.html`, and the `BELL_THEME_PAGES` lines in `adminNav.js`. Confirm live nav shows Brain; signed-out hits login | Those files on main; page loads; phase 13 Done | Push unrelated files; run an act; Smojo auto-push without Justin's go |
| 14 | Indexes + close | Done (2026-12-08) | 13 | solo | Confirm 1â€“13 Done. Set Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` on this README; `Done (YYYY-MM-DD)` on `docs/plans/README.md`, `docs/plans/brain/README.md`, and roadmap row | Four statuses Done (date); Auto-chain off; phase 14 Done | Mark Done if push skipped; start Plan 11 code |

## Suggested multi-chat sets

| Set | Phases | Notes |
|---|---|---|
| Wave 3 (`A`) | 3 + 4 + 5 | `today.js` / `decisions.js` / `experiments.js` |
| Wave 4 (`B`) | 6 + 7 + 8 | `scores.js` / `revive.js` / `acts.js` |
| Wave 5 (`C`) | 9 + 10 | `gate.js` / `usage.js` |

**Solo:** 1, 2, 11, 13, 14. **Docs:** 12.

## Status values

`Not started` Â· `Active` Â· `Blocked (â€¦)` Â· `Done (YYYY-MM-DD â€” one-line note)` Â· `Parked`
