# KK Brain brain page — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/brain-page phase N`.

Hard rules for every block: never call eBay, Amazon, or TikTok, never apply migrations or deploy, never spend money, never send push or email, never commit or push to main, never print secrets. Phase 13 is gated: workers do not run it. Auto runs that push with Justin's go.

---

## Phase 1 - Promote + findings

```text
Do KK brain/brain-page phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 10); docs/plans/brain/01-foundation/PROFIT-SOT.md; js/admin/lineItemsOrders/api.js (fetchOrderKpis, v_order_summary_plus); pages/admin/reviews.html (page shell); page_inserts/admin-nav.html; the migrations or README column lists for brain_notifications, brain_decisions, brain_act_log, brain_settings. Look for score, experiment, and revive tables. Do not invent names.

Do: If plan 05 or plan 09 is not Done, stop and leave this plan Not started. Otherwise mark this plan and the indexes Active. Write "Phase 1 findings" in the README: real column names, which of plans 06, 07, and 08 have tables, and the 500-row profit re-sum. Read only.

Exit when: findings are written; indexes are Active; phase 1 is Done.
Do not: edit the Orders page; invent columns; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Shell and nav link

```text
Do KK brain/brain-page phase 2. SOLO.

Read: README findings + PHASES phase 2; pages/admin/reviews.html; page_inserts/admin-nav.html (desktop links and adminMobileMenu).

Do: Create pages/admin/brain.html with the same head pattern (viewport, manifest, Tailwind, #kkAdminNavMount, initAdminNav('Brain')). Add eight tabs and empty panels: Today, Decisions, Experiments, Scores, Revive, Acts, Gate, Usage. Add script tags for js/admin/brain/empty.js and the eight tab modules. Create empty.js with one shared renderEmpty(panel, message) that escapes text. Stub each tab module so the page loads. Add a Brain link in the desktop list and the mobile menu without removing any link. Do not edit js/shared/adminNav.js.

Exit when: the page and both links exist; HTML tags balance; phase 2 is Done.
Do not: push; edit adminNav.js; call settings_update or undo; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Today tab

```text
Do KK brain/brain-page phase 3.

Read: README findings + PHASES phase 3; js/admin/brain/today.js; supabase/migrations/20261116_brain_notifications.sql.

Do: Implement today.js only. Load brain_notifications for today's America/New_York date. Open items first. Dismiss sets dismissed_at through the existing admin update policy. If the table is missing, call renderEmpty and do not throw. Escape all text.

Exit when: node --check js/admin/brain/today.js passes; phase 3 is Done.
Do not: edit brain.html or admin-nav.html; change the bell in adminNav.js; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Decisions tab

```text
Do KK brain/brain-page phase 4.

Read: README Phase 1 column list + PHASES phase 4. Use only those columns.

Do: Implement decisions.js only. List brain_decisions (newest first) with status, lever, sku, and rationale as recorded. Client-side filter by status. Missing table: renderEmpty('Waits on plan 05') even if phase 1 said it exists, so a dropped table does not blank the page. Escape text.

Exit when: node --check passes; phase 4 is Done.
Do not: invent columns; edit another tab file; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Experiments tab

```text
Do KK brain/brain-page phase 5.

Read: README findings (does the experiments table exist, and its columns) + PHASES phase 5.

Do: Implement experiments.js only. If phase 1 found no table, renderEmpty('Waits on plan 07') and do not query. If it exists, list active rows with the recorded columns. No end-listing control.

Exit when: node --check passes; the degrade path is in the file; phase 5 is Done.
Do not: create a table; edit another tab; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Scores tab

```text
Do KK brain/brain-page phase 6.

Read: README findings + PHASES phase 6; docs/plans/brain/01-foundation/DO-NOT-LIST.md.

Do: Implement scores.js only. If the scores table is missing, renderEmpty('Waits on plan 06'). If it exists, show a heat list (overall and per platform) using recorded columns. Do-not-list rows are labeled excluded and have no act button.

Exit when: node --check passes; phase 6 is Done.
Do not: compute scores; edit sensors; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Revive tab

```text
Do KK brain/brain-page phase 7.

Read: README findings + PHASES phase 7.

Do: Implement revive.js only. If no revive table, renderEmpty('Waits on plan 08'). If it exists, show the per-SKU board from recorded columns. Do not add an end-listing button.

Exit when: node --check passes; phase 7 is Done.
Do not: end a listing; edit another tab; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Acts and Undo tab

```text
Do KK brain/brain-page phase 8.

Read: README + PHASES phase 8; brain_act_log columns; brain-safe-act undo request shape.

Do: Implement acts.js only. List brain_act_log newest first, hide status previewed. Undo posts mode undo with act_log_id and shows the function's reason in plain words. Do not call the function while building. Missing table: renderEmpty.

Exit when: node --check passes; phase 8 is Done.
Do not: invoke undo; call eBay; edit brain-safe-act; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Gate and profit tab

```text
Do KK brain/brain-page phase 9.

Read: README + PHASES phase 9; docs/plans/brain/01-foundation/PROFIT-SOT.md; docs/plans/brain/01-foundation/FISCAL.md; js/admin/lineItemsOrders/api.js fetchOrderKpis.

Do: Implement gate.js only. Import fetchOrderKpis. Request trailing 30 days and display profit_cents next to $100, $150, and $200. Show a line that tools are not in this number. If the unfiltered result is capped at 500 rows, show the undercount warning. Offer an eBay slice via the platform argument (that path allows up to 10000). Do not write a second profit formula.

Exit when: node --check passes; the file imports fetchOrderKpis; phase 9 is Done.
Do not: query a different profit view; write orders; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Usage and settings tab

```text
Do KK brain/brain-page phase 10.

Read: README + PHASES phase 10; brain_settings columns from plan 09; brain-safe-act settings_update body.

Do: Implement usage.js only. Select the settings row (admin RLS). Show acts_enabled, per-act flags, caps, usage_week_pct, and whether heavy work is paused (null or >= 70). Save posts settings_update. Do not save during this phase. Missing table: renderEmpty('Waits on plan 09').

Exit when: node --check passes; phase 10 is Done.
Do not: flip the live switch; deploy; edit the governor; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Mobile and PWA pass

```text
Do KK brain/brain-page phase 11. SOLO.

Read: README + PHASES phase 11; pages/admin/brain.html; pages/admin/reviews.html head.

Do: In brain.html, make tabs wrap, keep tap targets at least 44px, and keep inputs at 16px under 640px. Confirm viewport and manifest match reviews.html. Open the page in a browser (Edge if available) at desktop width and at 390px. Click each tab. Record the click-through in the README, including one degrade state. Do not save settings and do not click Undo.

Exit when: the README notes each tab clicked and the phone-width result; phase 11 is Done.
Do not: push; edit tab files unless a tab cannot be used on a phone; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Page runbook

```text
Do KK brain/brain-page phase 12.

Read: README findings and click-through note + PHASES phase 12.

Do: Write RUNBOOK.md in this folder. Name each tab, the table or helper it reads, the 500-row warning, and the plan number a degrading tab is waiting on.

Exit when: the runbook exists; phase 12 is Done.
Do not: push; change queries; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Ship the page

```text
Do KK brain/brain-page phase 13. SOLO.
Not dispatched to workers. Auto runs this with Justin's go: commit and push only pages/admin/brain.html, js/admin/brain/*, and the Brain links in page_inserts/admin-nav.html. Confirm the live nav shows Brain and a signed-out visit goes to login. Do not push unrelated files and do not run an act.
```

## Phase 14 - Indexes + plan close

```text
Do KK brain/brain-page phase 14. SOLO.

Read: README + PHASES + RUNBOOK.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done and the page is on main. Set Status Done (date) on this README, both plan indexes, and the roadmap row.

Exit when: those four statuses say Done (date); phase 14 is Done.
Do not: mark Done if the push did not happen; start plan 11's code.
Stop.
```
