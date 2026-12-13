# KK Brain restock raise acts — prompts

**Every** PHASES row has a block. Smojo start: `"complete plan 30-restock-raise-acts"`. Chat slug: `Do KK brain/restock-raise-acts phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/30-restock-raise-acts-pN-selftest.mjs`.

The old lower confirm still returns `raise_not_allowed` when the target is above cache. Raise uses the new modes only (`raise_preview` / `raise_confirm` / `raise_undo` / `relist_preview`). Act type `ebay_qty_raise`; undo type `ebay_qty_raise_undo` → family `ebay_qty_raise` (never reuse `ebay_qty_undo`). Raise and relist call the plan 17 backorder guard (`checkSiteBackorderGuard`, `qty_set` or `relist`, with current/target on raise); flagged and unreadable refuse. `checkBrainPolicy` on raise_preview, raise_confirm, and relist_preview (raise is not policy-exempt). Fail closed unless `ebay_do_not_list === false`. Empty-on-error is not clearance. Never auto-end. No qty experiment. `windowFor` has no qty token. Confirm recomputes sellable — never trusts the bell payload. Knobs: `daily_caps.ebay_qty_raise` for act writes; `QTY_RAISE_SCAN_DAILY_BELL_CAP` and `PARCEL_RECEIVE_GAP_DAYS` as named exports.

---

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/restock-raise-acts phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 30; plan 04 README and brain-safe-act `raise_not_allowed`, the sync call, and undo via processEbayQuantityPatches; inventoryEbaySyncUtils.ts ENDED_STATUSES; ebayDoNotList.ts; 20260818_create_parcel_imports.sql; 20260821_receive_parcel_import_inventory.sql; brainLog.ts; brainPulseUtils.ts theme union; brainLogCore.ts THEME_LEVERS; brainGovernorCore.ts ACT_FAMILY_OF; siteBackorderGuard.ts; brainPolicy.ts POLICY_EXEMPT_ACT_TYPES; v_ebay_listing_workspace sold_qty_30d; v_inventory_channel_sync_candidates columns (confirm no rule_type); supabase/config.toml.

Do: If plan 04, 09, 13, 17, or 27 Status does not start with Done, or brain_settings / brainLog.ts / siteBackorderGuard.ts / brainPolicy.ts is missing, or the lower confirm no longer returns raise_not_allowed on a higher target, stop and leave Not started. Otherwise mark this plan and the indexes Active. Set **Auto-chain:** on and leave **Auto-run-gated:** off. Confirm the README Phase 1 findings table (sync modes, undo helper, ended statuses, site_only_backorder, parcel columns, do-not-list empty-on-error, sold_30d = v_ebay_listing_workspace.sold_qty_30d, no rule_type on sync candidates, prefix 20270217 free). Record the live `[functions.*]` count and any drift from that table.

Exit when: findings are confirmed in the README; indexes are Active only because deps are Done; phase 1 is Done.
Do not: change code; call eBay; flip a flag; weaken the lower path; invent a different sold_30d source; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 — Raise candidate view

```text
Do KK brain/restock-raise-acts phase 2.

Read: README Phase 1 findings; PHASES phase 2; the definition of v_inventory_channel_sync_candidates; v_ebay_listing_workspace.

Do: Add supabase/migrations/20270217_v_brain_qty_raise_candidates.sql. View v_brain_qty_raise_candidates joins the sync-candidates view by product_id (and variant_id as needed). Active listing, available_qty_nonneg greater than eBay qty, ebay_do_not_list IS FALSE, ended statuses excluded. Exclude site_only_backorder = true. Include virtual-bundle parents already present via sellable qty — do NOT reference rule_type on the sync-candidates view (that column does not exist). Left join v_ebay_listing_workspace.sold_qty_30d AS sold_30d. security_invoker = true. Revoke PUBLIC and anon. Grant authenticated SELECT. Do not add a table. Do not sum a code column.

Exit when: the file exists, excludes do-not-list and null do-not-list, has sold_30d from the workspace view, and has no rule_type on sync candidates; phase 2 is Done.
Do not: apply it; call eBay; invent rule_type on the candidates view; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Act-flag seed file

```text
Do KK brain/restock-raise-acts phase 3.

Read: README decisions; PHASES phase 3; the brain_settings migration from plan 09.

Do: Add supabase/migrations/20270217b_ebay_qty_raise_flags.sql. Set act_type_enabled.ebay_qty_raise false and ebay_relist false on the singleton, and add daily_caps.ebay_qty_raise equal to the existing ebay_qty_lower cap. Do not set acts_enabled false. Do not set either new flag true. Do not add a new settings column for scan/gap knobs (those are named exports).

Exit when: the file keeps both flags false and seeds the raise daily cap; phase 3 is Done.
Do not: apply it; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 — Raise and relist rules

```text
Do KK brain/restock-raise-acts phase 4.

Read: README + PHASES phase 4 + Phase 1 findings; inventoryEbaySyncUtils.ts ENDED_STATUSES source string only (do not edit that file).

Do: Add supabase/functions/_shared/brainQtyRaise.ts. Export RAISE_ACT_TYPE ("ebay_qty_raise"), RAISE_UNDO_ACT_TYPE ("ebay_qty_raise_undo"), QTY_RAISE_SCAN_DAILY_BELL_CAP (5), the refusal-code map, and a copy of ENDED_STATUSES. Pure function: raise when the listing is active and sellable is greater than live qty; relist_proposal when status is ended; refuse unless ebay_do_not_list === false, including a lookup error. Take the checkSiteBackorderGuard decision (qty_set or relist) as an input; flagged and unreadable refuse. Refuse live-deduction off and unknown sellable. Target equals sellable, never above it. Self-test asserts the ended-set copy matches the sync-utils source string. No fetch. No windowFor.

Exit when: `node scripts/brain/30-restock-raise-acts-p4-selftest.mjs` exits 0; phase 4 is Done.
Do not: edit brain-safe-act; call relist-ebay-from-product; edit inventoryEbaySyncUtils.ts; invent a day count; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 5 — Unreceived parcel mismatch

```text
Do KK brain/restock-raise-acts phase 5.

Read: README + PHASES phase 5; parcel_imports columns from Phase 1 findings.

Do: Add supabase/functions/_shared/brainParcelReceiveGap.ts. Export PARCEL_RECEIVE_GAP_DAYS (2). Approved import, inventory_received_at null, approved_at older than that many days, returns a propose-only payload. If view v_brain_parcel_receive_gap exists, use delivered-and-not-received instead. A query error returns no rows and does not receive. No carrier client. No purchase.

Exit when: `node scripts/brain/30-restock-raise-acts-p5-selftest.mjs` exits 0; phase 5 is Done.
Do not: call Baestao or a carrier; receive stock; edit brain-ebay-pulse; place an order; hardcode days outside the named export; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 — Raise preview, confirm, undo

```text
Do KK brain/restock-raise-acts phase 6. SOLO.

Read: README + PHASES phase 6; brain-safe-act/index.ts (keep the raise_not_allowed branch); brainQtyRaise.ts; brainLog.ts; brainPulseUtils.ts; brainLogCore.ts; brainGovernorCore.ts ACT_FAMILY_OF; the undo block that calls processEbayQuantityPatches; plan 29 image confirm policy pattern.

Do: Add raise_preview, raise_confirm, raise_undo, and relist_preview. Preview writes a qty_raise bell with before and after, decision_id, and an idempotent dedupe_key, and does not call eBay. Add qty_raise and parcel_not_received to PulseItem["theme"] and THEME_LEVERS in brainLogCore.ts (qty_raise = "qty", parcel_not_received = "restock_parcel"). In brainGovernorCore.ts only, add ACT_FAMILY_OF.ebay_qty_raise_undo = "ebay_qty_raise" (do not reuse ebay_qty_undo). Confirm recomputes sellable and route (never trusts the bell), re-checks rules, acts_enabled, ebay_qty_raise, the daily cap, ebay_do_not_list === false, checkBrainPolicy, and the backorder guard (checkSiteBackorderGuard, qty_set, currentQty + targetQty), then calls sync-ebay-inventory-quantity for one variant with limit 1 (variation_child_update_qty when the row is a variation child). Already-matched sellable <= live → no write. Undo patches targetQty back to before_qty, logs ebay_qty_raise_undo, and refuses when live qty is no longer after_qty. relist_preview does not call relist-ebay-from-product or relist-ebay-variation-group. The old lower confirm still returns raise_not_allowed. Missing settings refuse. A failed decision write does not patch. Do not insert a brain_experiments row. Do not call windowFor. Keep README refusal codes in sync with code. Call checkBrainPolicy on raise_preview, raise_confirm, and relist_preview. No away gate on raise and undo.

Exit when: `node scripts/brain/30-restock-raise-acts-p6-selftest.mjs` exits 0; refusal codes match README; phase 6 is Done.
Do not: deploy; invoke the function; turn a flag on; end a listing; reuse ebay_qty_undo for raise; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 — Phone raise page

```text
Do KK brain/restock-raise-acts phase 7.

Read: README phone decision; PHASES phase 7; one existing admin page shell.

Do: Add pages/admin/qty-raise.html and js/admin/brainQtyRaise.js. Show before qty, after qty, Confirm, and Undo. Wire them to raise_preview, raise_confirm, and raise_undo. Large buttons. Do not edit pages/admin/brain.html.

Exit when: node --check passes; before and after are on the page; phase 7 is Done.
Do not: edit adminNav.js; push to main; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 — Bell confirm

```text
Do KK brain/restock-raise-acts phase 8. SOLO.

Read: js/shared/adminNav.js stock_sync block and BELL_THEME_PAGES; PHASES phase 8.

Do: BELL_THEME_PAGES.qty_raise links to /pages/admin/qty-raise.html. Do not change stock_sync. The lower Confirm stays on stock_sync. Do not add a Confirm for parcel_not_received.

Exit when: the qty_raise link exists and stock_sync is unchanged; phase 8 is Done.
Do not: push to main; send push; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 — Pulse raise scan

```text
Do KK brain/restock-raise-acts phase 9. SOLO.

Read: README + PHASES phase 9; brain-ebay-pulse/index.ts image_gap_scan branch; brainParcelReceiveGap.ts; the raise view SQL; brainQtyRaise.ts QTY_RAISE_SCAN_DAILY_BELL_CAP.

Do: Add mode qty_raise_scan, branched before runAllSensors (clone image_gap_scan shape). Keep preview, send, and store. Light. Insert qty_raise and parcel_not_received bells, propose_only, decision_id set, deduped per day. Refuse unless ebay_do_not_list === false. Run checkBrainPolicy per candidate; skip on block. Write the decision through brainLog.ts. Do not edit THEME_LEVERS again (phase 6 owns that). No new function. Rank by sold_30d and insert at most QTY_RAISE_SCAN_DAILY_BELL_CAP qty_raise bells per day.

Exit when: `node scripts/brain/30-restock-raise-acts-p9-selftest.mjs` exits 0; phase 9 is Done.
Do not: deploy; call eBay; edit brainPulseSensors.ts; hardcode a bell cap outside the named export; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 10 — Phone confirm script

```text
Do KK brain/restock-raise-acts phase 10.

Read: README + the raise page + PHASES phase 10.

Do: Write PHONE.md in this folder. Steps: open the bell, open qty_raise, read before and after, Confirm, then Undo, then turn ebay_qty_raise off (undo before flag off). State that phase 13 follows this script and that stock_sync remains the plan 04 lower Confirm.

Exit when: PHONE.md names the page and both buttons; phase 10 is Done.
Do not: push; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 — Rule fixtures

```text
Do KK brain/restock-raise-acts phase 11.

Read: brainQtyRaise.ts; brainParcelReceiveGap.ts; brainGovernorCore.ts ACT_FAMILY_OF; PHASES phase 11.

Do: Node self-test (no Deno): do-not-list null and lookup-error refuse, ended status is relist_proposal, target is never above sellable, the backorder guard refuses a raise or relist when flagged or unreadable, the old confirm still returns raise_not_allowed, the gap uses PARCEL_RECEIVE_GAP_DAYS, missing settings fail closed, no windowFor day count is hardcoded, ACT_FAMILY_OF maps ebay_qty_raise_undo to ebay_qty_raise, and the ended-set copy matches inventoryEbaySyncUtils.ts. Run those tests only.

Exit when: `node scripts/brain/30-restock-raise-acts-p11-selftest.mjs` exits 0; phase 11 is Done.
Do not: call eBay; deploy; invent an experiment; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 12 — Apply, deploy, and push (GATED)

```text
Do KK brain/restock-raise-acts phase 12. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover push to main.

Read: PHASES phase 12; supabase/migrations/20270217_v_brain_qty_raise_candidates.sql; supabase/migrations/20270217b_ebay_qty_raise_flags.sql; supabase/config.toml.

Do:
1. Re-check `[functions.*]` count (must not add a function).
2. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270217_v_brain_qty_raise_candidates.sql`
3. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270217b_ebay_qty_raise_flags.sql`
4. Run the plan's RLS audit path until it prints RLS_AUDIT_PASSED.
5. `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
6. `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
7. Unauthenticated POST to both functions → 401. Record in EVIDENCE.md. Function count unchanged. Both new flags still false.
8. Commit and push only pages/admin/qty-raise.html, js/admin/brainQtyRaise.js, and the adminNav.js qty_raise link.
Do not: raise a listing; relist; turn a flag on; `supabase db push`; `functions download`; schedule cron; push unrelated files.

Exit when: SQL applied; RLS_AUDIT_PASSED; both functions deployed; 401s recorded; named files pushed; flags false; phase 12 Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 12 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 — One-listing raise smoke (GATED)

```text
Do KK brain/restock-raise-acts phase 13. SOLO.
**Auto-run-gated:** off — wait for Justin's explicit go (standing go does NOT cover a live qty raise).

Read: README + PHONE.md + PHASES phase 13.

Do: Justin names one active listing where sellable is greater than eBay qty, ebay_do_not_list === false, and the backorder guard allows qty_set. Follow PHONE.md. Flag off must refuse. Turn ebay_qty_raise on, preview, confirm, read live qty, undo, read live qty, THEN turn ebay_qty_raise off. Preview one do-not-list SKU and one ended listing and show the refusal or relist_proposal. Do not call relist-ebay-from-product. Spot-check the old lower confirm still returns raise_not_allowed on a higher target, and do not let that path raise. Write EVIDENCE.md with act ids and both qtys. payload.is_test true on synthetic rows. Do not DELETE brain_decisions. Leave ebay_relist false. Do not print EBAY_ENABLE_LIVE_QUANTITY_PATCH.
Do not: raise a second listing; leave the flag on; turn the flag off before undo; end a listing; open a qty experiment.

Exit when: evidence shows refuse, raise, undo, the lower path still blocked, and no relist call; both flags are off; phase 13 is Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 13 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 — Mismatch bell evidence (GATED)

```text
Do KK brain/restock-raise-acts phase 14. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover a live bell insert.

Read: README + EVIDENCE.md + PHASES phase 14; brainParcelReceiveGap.ts PARCEL_RECEIVE_GAP_DAYS.

Do: Query parcel_imports where status is approved and inventory_received_at is null. If the query errors, write the error in EVIDENCE.md and insert nothing. If approved_at is older than PARCEL_RECEIVE_GAP_DAYS, insert one parcel_not_received bell with decision_id and an idempotent dedupe_key, and record its id. If none, write "no live mismatch" and insert nothing. Do not invent a parcel.
Do not: call receive_parcel_import_inventory; call a carrier; place an order; apply SQL; deploy; schedule cron.

Exit when: evidence states the query result; phase 14 is Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 14 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 15 — Ops runbook

```text
Do KK brain/restock-raise-acts phase 15.

Read: README, EVIDENCE.md, PHONE.md.

Do: Write RUNBOOK.md: raise versus the plan 04 lower path, undo family ebay_qty_raise / ebay_qty_raise_undo, site_only_backorder, flags off after smoke, relist stays a proposal, what parcel_not_received means, how to adjust daily_caps.ebay_qty_raise via settings_update vs QTY_RAISE_SCAN_DAILY_BELL_CAP / PARCEL_RECEIVE_GAP_DAYS via constant + redeploy, confirm no-op when sale sync already matched, no qty experiment, phone steps. Link PHONE.md and EVIDENCE.md from the README.

Exit when: the runbook exists and links the evidence; phase 15 is Done.
Do not: deploy; change live qty; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 — Indexes + plan close (solo)

```text
Do KK brain/restock-raise-acts phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 12, 13, and 14. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README. Set Done (date) on docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Leave Auto-run-gated unchanged.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase still open; start another plan's code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/30-restock-raise-acts -Phase 16 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
