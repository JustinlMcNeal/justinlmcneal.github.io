# KK Brain brain page — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/brain-page phase N`.

Hard rules across all phases (1–14): never call eBay, Amazon, TikTok, or social APIs; never apply migrations or deploy Edge Functions; never spend money; never send push or email; never print secrets; never require `deno` (use `node --check` on new JS). Phases 1–12 never commit or push to `main`.

Phase **13** is **GATED** with `**Auto-run-gated:** off` (pushes `main`). Workers never run it; `next.ps1` prints `WAITING ON OWNER`. Justin (or Auto with explicit go) ships the allowlisted files, then marks the phase Done with `-Chain`.

---

## Phase 1 - Promote + findings

```text
Do KK brain/brain-page phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 10); docs/plans/brain/01-foundation/PROFIT-SOT.md; js/admin/lineItemsOrders/api.js (fetchOrderKpis); pages/admin/reviews.html; page_inserts/admin-nav.html; js/shared/guard.js; js/shared/adminNav.js (BELL_THEME_PAGES + callSafeAct); plan 05/06/07/08/09 README locks for views and settings_update; migrations or live column lists for brain_notifications, brain_decisions, brain_act_log, brain_settings. Confirm whether v_brain_sku_scores_heat, v_brain_experiments_active, v_brain_revive_board exist. Do not invent names.

Do: If plan 05 or plan 09 Status does not start with Done, stop and leave this plan Not started. Otherwise mark this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active; set `**Auto-chain:** on` and keep `**Auto-run-gated:** off`. Append "## Phase 1 findings" listing: real notification/decision/act_log/settings columns; exact v_brain_sku_scores_heat column names from 20261219_brain_sku_scores.sql when present; whether v_brain_experiments_active and v_brain_revive_board exist; fetchOrderKpis 500 vs 10k + dateFrom/dateTo YYYY-MM-DD behavior; settings_update payload keys; current BELL_THEME_PAGES (note revive still ebay-listings until phase 2). Read only.

Exit when: findings written; indexes Active iff 05+09 Done; phase 1 Done.
Do not: edit Orders KPI code; invent columns; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 1 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 2 - Shell, nav, bell links

```text
Do KK brain/brain-page phase 2. SOLO.

Read: README findings + PHASES phase 2; pages/admin/reviews.html; page_inserts/admin-nav.html; js/shared/guard.js; js/shared/adminNav.js (BELL_THEME_PAGES only); js/shared/supabaseClient.js.

Do: Create pages/admin/brain.html (viewport, manifest, Tailwind, #kkAdminNavMount, eight tab buttons + panels with ids matching hash names, phone CSS from reviews). Script tags: ONLY /js/admin/brain/index.js and /js/shared/pwa.js. Create index.js: const check = await requireAdmin(); if (!check.ok) location.replace(login?next=pathname+search+hash); initAdminNav('Brain'); wire tab clicks + hashchange for #today|#decisions|#experiments|#scores|#revive|#acts|#gate|#usage (default today); lazy-import each tab's mount(panel). Create empty.js (renderEmpty escapes) and client.js (escHtml, easternDateKey America/New_York, getSb as thin alias of getSupabaseClient, isMissingRelation for 42P01/does-not-exist, invokeSafeAct with plain refusals including kill_switch_off / settings_unavailable / invalid_settings_payload / decision_log_failed / settings_write_failed). Stub eight tab modules exporting async mount(panel) placeholders. Add Brain link after Inventory in desktop and mobile admin-nav.html. In adminNav.js change ONLY BELL_THEME_PAGES: health → /pages/admin/brain.html#usage, experiment → …#experiments, revive → …#revive.

Exit when: page + both nav links exist; signed-out redirect includes next; node --check passes on new JS; hash #gate selects Gate panel; phase 2 Done.
Do not: push; edit Confirm/Undo handlers; add per-tab script tags; call settings_update or undo; fill real tab queries; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 2 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 3 - Today tab

```text
Do KK brain/brain-page phase 3. Parallel group A (own file: js/admin/brain/today.js only).

Read: README findings + PHASES phase 3; js/admin/brain/today.js; js/admin/brain/client.js; js/admin/brain/empty.js; supabase/migrations/20261116_brain_notifications.sql.

Do: Implement today.js mount only. Load brain_notifications for easternDateKey() created_for_date, order open first (dismissed_at nulls first) then created_at desc, .limit(200). Show theme/severity/sku/title/detail. Dismiss sets dismissed_at only (no Confirm/preview). isMissingRelation → Waits empty; zero rows → friendly empty. Escape all DB strings.

Exit when: node --check js/admin/brain/today.js passes; both empty paths exist; phase 3 Done.
Do not: edit brain.html, index.js, nav, or other tabs; add Confirm/preview; change Confirm/Undo in adminNav.js; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 3 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 4 - Decisions tab

```text
Do KK brain/brain-page phase 4. Parallel group A (own file: js/admin/brain/decisions.js only).

Read: README Phase 1 column list + PHASES phase 4; plan 05 views v_brain_decisions_recent / v_brain_decisions_open.

Do: Implement decisions.js only. Prefer v_brain_decisions_recent (fallback brain_decisions with .eq('is_test', false)). Newest first, .limit(200). Show status, lever, sku, platform, rationale, actor, ts. Client-side status filter. isMissingRelation → Waits on plan 05; zero rows → friendly empty. Escape text.

Exit when: node --check passes; phase 4 Done.
Do not: invent columns; edit another tab file; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 4 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 5 - Experiments tab

```text
Do KK brain/brain-page phase 5. Parallel group A (own file: js/admin/brain/experiments.js only).

Read: README findings + PHASES phase 5; plan 07 v_brain_experiments_active contract.

Do: Implement experiments.js only. Query v_brain_experiments_active (.limit(200)) with phase 1 columns; on isMissingRelation renderEmpty('Waits on plan 07') (runtime degrade even if findings said it existed). No end-listing control.

Exit when: node --check passes; runtime degrade path in file; phase 5 Done.
Do not: create a table; edit another tab; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 5 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 6 - Scores tab

```text
Do KK brain/brain-page phase 6. Parallel group B (own file: js/admin/brain/scores.js only).

Read: README findings + PHASES phase 6; docs/plans/brain/06-sku-score/README.md (v_brain_sku_scores_heat); docs/plans/brain/01-foundation/DO-NOT-LIST.md.

Do: Implement scores.js only. Select from v_brain_sku_scores_heat using exact findings columns (overall_score, overall_state, overall_top_drag, overall_excluded_reason, ebay_*/site_*/amazon_*, is_virtual_bundle, …) ordered overall_score ASC NULLS LAST (.limit(500); PostgREST nullsFirst:false). isMissingRelation → Waits on plan 06. Excluded rows labeled; zero marketplace act buttons.

Exit when: node --check passes; phase 6 Done.
Do not: invent column names; compute scores; edit sensors; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 6 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 7 - Revive tab

```text
Do KK brain/brain-page phase 7. Parallel group B (own file: js/admin/brain/revive.js only).

Read: README findings + PHASES phase 7; docs/plans/brain/08-revive-workflow/README.md (v_brain_revive_board columns).

Do: Implement revive.js only. Source is v_brain_revive_board (NOT a separate table). List board rows (.limit(200)) using Plan 08 column names only: sku, product_name, current_step, current_lever, current_status, current_outcome, next_action, tried_count, skipped_count, package (plus any extras Phase 1 recorded). isMissingRelation → Waits on plan 08. Do not add an end-listing button.

Exit when: node --check passes; phase 7 Done.
Do not: end a listing; invent a revive table; invent aliases like step/lever/status; edit another tab; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 7 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 8 - Acts and Undo tab

```text
Do KK brain/brain-page phase 8. Parallel group B (own file: js/admin/brain/acts.js only).

Read: README + PHASES phase 8; brain_act_log columns; adminNav.js undo call shape ({ mode:'undo', act_log_id }); client.js invokeSafeAct.

Do: Implement acts.js only. List brain_act_log newest first, statuses applied|undone|failed (hide previewed), .limit(100). Show Undo only when status==='applied' && act_type!=='undo' && !undo_of; button calls invokeSafeAct({ mode:'undo', act_log_id }) and shows plain-word refusal/success. Do not invoke while building. isMissingRelation → renderEmpty.

Exit when: node --check passes; phase 8 Done.
Do not: invoke undo against live data; call eBay; edit brain-safe-act; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 8 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 9 - Gate and profit tab

```text
Do KK brain/brain-page phase 9. Parallel group C (own file: js/admin/brain/gate.js only).

Read: README + PHASES phase 9; docs/plans/brain/01-foundation/PROFIT-SOT.md; docs/plans/brain/01-foundation/FISCAL.md; js/admin/lineItemsOrders/api.js fetchOrderKpis.

Do: Implement gate.js only. Import fetchOrderKpis (accept its second createClient — same as Orders+adminNav; do not fork profit math). Compute trailing 30 inclusive America/New_York calendar days as YYYY-MM-DD (en-CA) into dateFrom/dateTo. Display profit_cents against $100 / $150 / $200. State tools are not in this number. If unfiltered orders_count > 500, show the PROFIT-SOT undercount warning. Offer an eBay slice via platform:'ebay' (10k path) and warn if that slice orders_count > 10000. Do not edit api.js.

Exit when: node --check passes; file imports fetchOrderKpis; phase 9 Done.
Do not: query a different profit view; write orders; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 9 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 10 - Usage and settings tab

```text
Do KK brain/brain-page phase 10. Parallel group C (own file: js/admin/brain/usage.js only).

Read: README + PHASES phase 10; docs/plans/brain/09-trust-and-seatbelts/README.md settings_update contract; brain_settings columns.

Do: Implement usage.js only. Select brain_settings where id = 1 (admin RLS). Show acts_enabled, act_type_enabled, daily_caps, fail_streak_limit, usage_week_pct, usage_entered_at, heavy-paused (null or >= 70), and usageStale (entered_at null or > 7d). Save posts invokeSafeAct settings_update with only changed keys (never a full wiped act_type_enabled/daily_caps object). Do not save during this phase. isMissingRelation → Waits on plan 09.

Exit when: node --check passes; phase 10 Done.
Do not: flip the live switch; wipe jsonb maps; deploy; edit the governor; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 10 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 11 - Mobile and PWA pass

```text
Do KK brain/brain-page phase 11. SOLO.

Read: README + PHASES phase 11; pages/admin/brain.html; pages/admin/reviews.html head.

Do: In brain.html only, make tabs wrap, keep tap targets ≥ 44px, inputs 16px under 640px. Confirm viewport and manifest match reviews.html. Open in Edge at desktop width and ~390px. Click each hash tab. Record the click-through in the README, including one degrade empty state. Do not save settings and do not click Undo.

Exit when: README notes each tab clicked and the phone-width result; phase 11 Done.
Do not: push; edit tab files unless a tab cannot be used on a phone; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 11 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 12 - Page runbook

```text
Do KK brain/brain-page phase 12. Parallel X (own file: docs/plans/brain/10-brain-page/RUNBOOK.md only).

Read: README findings and click-through note + PHASES phase 12.

Do: Write RUNBOOK.md in this folder. Name each tab, the view/table/helper it reads, the 500-row Gate warning, settings_update shape, hash deep-links, BELL_THEME_PAGES targets (health/experiment/revive), and which plan number a degrading tab waits on.

Exit when: runbook exists; phase 12 Done.
Do not: push; change queries; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 12 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 13 - Ship the page (GATED — Auto-run-gated: off)

```text
Do KK brain/brain-page phase 13. SOLO.
WAITING ON OWNER (Auto-run-gated: off — this phase pushes main).

Justin go (or Auto with explicit owner go):
1. Verify PHASES rows 11 and 12 are Done.
2. Commit + push ONLY: pages/admin/brain.html, js/admin/brain/*, Brain links in page_inserts/admin-nav.html, and the BELL_THEME_PAGES lines in js/shared/adminNav.js.
3. Confirm live nav shows Brain and a signed-out visit redirects to login with next=.
4. Do not push unrelated files; do not run an act.

Exit when: those files are on main and the page loads signed-in.
Do not: Smojo auto-push without Justin's go; include unrelated files.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 13 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 14 - Indexes + plan close

```text
Do KK brain/brain-page phase 14. SOLO.

Read: README + PHASES + RUNBOOK.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1–13 are Done and the page is on main. Set Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` on this README; set Status `Done (YYYY-MM-DD)` on docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); Auto-chain off; phase 14 Done.
Do not: mark Done if the push did not happen; start plan 11's code; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/10-brain-page -Phase 14 -Status Done -Chain` from the repo root (next.ps1 should report `[brain/brain-page] all phases Done.`) and summarize the completed plan for Justin. Then stop.
```
