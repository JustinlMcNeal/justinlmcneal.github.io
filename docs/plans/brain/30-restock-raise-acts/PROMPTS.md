# KK Brain restock raise acts — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/restock-raise-acts phase N`.

Hard rules for every block: never call eBay, Amazon, or TikTok, never apply migrations or deploy, never spend money, never commit or push to main, never print secrets. Phases 12, 13, and 14 are gated: workers do not run them. Auto runs those with Justin's go.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/restock-raise-acts phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 30); docs/plans/brain/04-safe-acts/README.md; supabase/functions/brain-safe-act/index.ts (raise_not_allowed, sync call, undo via processEbayQuantityPatches); supabase/functions/_shared/inventoryEbaySyncUtils.ts (ENDED_STATUSES); supabase/migrations/20260818_create_parcel_imports.sql and 20260821_receive_parcel_import_inventory.sql; supabase/config.toml.

Do: If plan 04, 09, or 13 is not Done, or brain_settings is missing, stop and leave this plan Not started. Otherwise mark this plan and the indexes Active. Under "Phase 1 findings", record the sync modes, the undo helper, ended statuses, whether site_only_backorder exists, that parcel status has no received value, and that no tracking column exists. Count [functions.*]. Read only.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change code; call eBay; flip a flag; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Raise candidate view

```text
Do KK brain/restock-raise-acts phase 2.

Read: README Phase 1 findings; PHASES phase 2; the definition of v_inventory_channel_sync_candidates that findings name.

Do: Add one migration creating view v_brain_qty_raise_candidates. Active listing, sellable greater than eBay qty, ebay_do_not_list false, ended statuses excluded. Revoke anon and public. Grant authenticated SELECT. Do not add a table. Do not reference site_only_backorder unless findings say the column exists.

Exit when: the file exists and excludes do-not-list; phase 2 is Done.
Do not: apply it; call eBay; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Act-flag seed file

```text
Do KK brain/restock-raise-acts phase 3.

Read: README decisions; PHASES phase 3; the brain_settings migration from plan 09.

Do: Add one migration that sets act_type_enabled.ebay_qty_raise false and ebay_relist false on the singleton, and adds daily cap keys equal to the existing ebay_qty_lower cap. Do not set acts_enabled false. Do not set either new flag true.

Exit when: the file keeps both flags false; phase 3 is Done.
Do not: apply it; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Raise and relist rules

```text
Do KK brain/restock-raise-acts phase 4.

Read: README + PHASES phase 4 + Phase 1 findings.

Do: Add supabase/functions/_shared/brainQtyRaise.ts. Pure function: raise when the listing is active and sellable is greater than live qty; relist_proposal when status is ended; refuse do-not-list, backorder when the column exists, live-deduction off, and unknown sellable. Target equals sellable, never above it. No fetch.

Exit when: deno check passes; phase 4 is Done.
Do not: edit brain-safe-act; call relist-ebay-from-product; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Unreceived parcel mismatch

```text
Do KK brain/restock-raise-acts phase 5.

Read: README + PHASES phase 5; parcel_imports columns from Phase 1 findings.

Do: Add supabase/functions/_shared/brainParcelReceiveGap.ts. Approved import, inventory_received_at null, approved_at older than 2 days, returns a propose-only payload. If view v_brain_parcel_receive_gap exists, use delivered-and-not-received instead. No carrier client.

Exit when: deno check passes; phase 5 is Done.
Do not: call Baestao or a carrier; receive stock; edit brain-ebay-pulse; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Raise preview, confirm, undo

```text
Do KK brain/restock-raise-acts phase 6. SOLO.

Read: README + PHASES phase 6; brain-safe-act/index.ts; brainQtyRaise.ts; brainLog.ts; the existing undo block that calls processEbayQuantityPatches.

Do: Add raise_preview, raise_confirm, raise_undo, and relist_preview. Preview writes a qty_raise bell payload with before and after and does not call eBay. Confirm re-checks rules, acts_enabled, ebay_qty_raise, and the daily cap, then calls sync-ebay-inventory-quantity for one variant with limit 1 (variation_child_update_qty when the row is a variation child). Undo patches targetQty back to before_qty and refuses when live qty is no longer after_qty. relist_preview does not call relist-ebay-from-product or relist-ebay-variation-group. The old lower confirm still returns raise_not_allowed. Missing settings refuse. A failed decision write does not patch. List refusal codes in the README.

Exit when: deno check passes; refusal codes are listed; phase 6 is Done.
Do not: deploy; invoke the function; turn a flag on; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Phone raise page

```text
Do KK brain/restock-raise-acts phase 7.

Read: README phone decision; PHASES phase 7; one existing admin page shell.

Do: Add pages/admin/qty-raise.html and js/admin/brainQtyRaise.js. Show before qty, after qty, Confirm, and Undo. Wire them to raise_preview, raise_confirm, and raise_undo. Large buttons. If pages/admin/brain.html exists, mount the same script.

Exit when: node --check passes; before and after are on the page; phase 7 is Done.
Do not: edit adminNav.js; push to main; call eBay; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Bell confirm

```text
Do KK brain/restock-raise-acts phase 8. SOLO.

Read: js/shared/adminNav.js stock_sync block; PHASES phase 8.

Do: Theme qty_raise links to /pages/admin/qty-raise.html. Do not change stock_sync.

Exit when: the new theme exists and stock_sync is unchanged; phase 8 is Done.
Do not: push to main; send push; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Pulse raise scan

```text
Do KK brain/restock-raise-acts phase 9. SOLO.

Read: README + PHASES phase 9; brain-ebay-pulse/index.ts; brainParcelReceiveGap.ts; the raise view SQL.

Do: Add mode qty_raise_scan, admin JWT or x-cron-secret. Light. Insert qty_raise and parcel_not_received bell rows, propose_only, deduped per day. Skip ebay_do_not_list. Write a decision through brainLog.ts. No new function.

Exit when: deno check passes; phase 9 is Done.
Do not: deploy; call eBay; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Phone confirm script

```text
Do KK brain/restock-raise-acts phase 10.

Read: README + the raise page + PHASES phase 10.

Do: Write PHONE.md in this folder. Steps: open the bell, open qty_raise, read before and after, Confirm, then Undo. State that phase 13 follows this script.

Exit when: PHONE.md names the page and both buttons; phase 10 is Done.
Do not: push; call eBay; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Rule fixtures

```text
Do KK brain/restock-raise-acts phase 11.

Read: brainQtyRaise.ts; brainParcelReceiveGap.ts; PHASES phase 11.

Do: Deno tests: do-not-list refuses, ended status is relist_proposal, target is never above sellable, the gap uses 2 days, missing settings fail closed. Run those tests only.

Exit when: deno test passes; phase 11 is Done.
Do not: call eBay; deploy; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Apply, deploy, and push (gated)

```text
Do KK brain/restock-raise-acts phase 12. SOLO.
Not dispatched to workers. Auto runs this with Justin's go.

Read: README + PHASES phase 12 + both migration files.

Do: Confirm no new function. Apply the view and the flag seed. Deploy brain-safe-act and brain-ebay-pulse. Push only the qty-raise page, its script, and the adminNav.js qty_raise link. Record 401 and an unchanged function count. Confirm both new flags are false.

Exit when: SQL is applied, both functions are deployed, the page is pushed, flags are false, and phase 12 is Done.
Do not: raise a listing; relist; turn a flag on.
```

## Phase 13 - One-listing raise smoke (gated)

```text
Do KK brain/restock-raise-acts phase 13. SOLO.
Not dispatched to workers. Auto runs this with Justin's go.

Read: README + PHONE.md + PHASES phase 13.

Do: Justin names one active listing where sellable is greater than eBay qty, not do-not-list and not backorder. Follow PHONE.md. Flag off must refuse. Turn ebay_qty_raise on, preview, confirm, read live qty, undo, read live qty. Preview one do-not-list SKU and one ended listing and show the refusal or relist_proposal. Do not call relist-ebay-from-product. Write EVIDENCE.md with act ids and both qtys. Turn ebay_qty_raise off. Leave ebay_relist false. Do not print EBAY_ENABLE_LIVE_QUANTITY_PATCH.

Exit when: evidence shows refuse, raise, undo, and no relist call; both flags are off; phase 13 is Done.
Do not: raise a second listing; leave the flag on.
```

## Phase 14 - Mismatch bell evidence (gated)

```text
Do KK brain/restock-raise-acts phase 14. SOLO.
Not dispatched to workers. Auto runs this with Justin's go.

Read: README + EVIDENCE.md + PHASES phase 14.

Do: Query parcel_imports where status is approved and inventory_received_at is null. If approved_at is older than 2 days, insert one parcel_not_received bell and record its id in EVIDENCE.md. If none, write "no live mismatch" and insert nothing.

Exit when: evidence states the query result; phase 14 is Done.
Do not: call receive_parcel_import_inventory; call a carrier; invent a parcel.
```

## Phase 15 - Ops runbook

```text
Do KK brain/restock-raise-acts phase 15.

Read: README, EVIDENCE.md, PHONE.md.

Do: Write RUNBOOK.md: raise versus the plan 04 lower path, undo, flags off after smoke, relist stays a proposal, what parcel_not_received means, phone steps. Link PHONE.md and EVIDENCE.md.

Exit when: the runbook exists and links the evidence; phase 15 is Done.
Do not: deploy; change live qty; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/restock-raise-acts phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 12, 13, and 14. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase still open; start another plan's code.
Stop.
```
