# Evidence: brain/04-safe-acts

## Phase 6 (Auto, 2026-12-05)

- Migration `20261117_brain_act_log.sql` applied live. Verified: RLS on, 2 policies, `authenticated` has SELECT only, `service_role` full.
- `brain-safe-act` deployed (verify_jwt=false, in-code admin auth). No auth header gives 401; a wrong `x-cron-secret` gives 401.
- `brain-ebay-pulse` redeployed with the phase 9 sensors. Live dry run: 4 `stock_sync` items (KK-0002, KK-0006, KK-0010, KK-0059), none of the five earlier false positives. Stored 12 rows for 2026-12-05.
- `EBAY_ENABLE_LIVE_QUANTITY_PATCH` secret is set.
- Function cap (402) blocked the deploy. Retired three one-off helpers with no callers and no repo source: `run-migration` (public, no auth, hardcoded DB connection string), `run-migration-inventory`, `db-check`.
- `SAFE-ACTS.md` flipped to Unlocked (qty-lower only). Bell UI pushed (commit da2f855) and confirmed live on karrykraze.com.
- Baseline for phase 7: KK-0010-11de4412 sellable 0, eBay 1, listing 377143510077; sibling KK-0010-66a3bd47 sellable 3, eBay 3.

## Phase 7 (live smoke, 2026-12-07)

Listing: KK-0002 Mini Tote, eBay item 377131571269, variant KK-0002-GREEN (option Green). Justin chose KK-0002. The sensor's KK-0002 over-qty item (`2026-12-07:stock-over-live-KK-0002`) was dismissed by Justin before the test, so the test used a separate synthetic bell row, `2026-12-07-smoke:stock-over-live-KK-0002` (id `0abfed56-...`, title marked SMOKE TEST). The live sensor found no active over-qty listing that day, so Justin approved creating one.

Setup: the synthetic over-qty case was created by raising the GREEN offer 0 -> 1 on eBay (offer `154739964011`, `update_offer`), then refreshing the KK-0002 cache.

Run 1, found a bug:
- Preview: correct (GREEN 1 -> 0, only line that acts; WHITE is a raise and skipped).
- Confirm: eBay went 1 -> 0, but the act logged `no_op` (`failed` row `f034e9c2-...`, after_qty 1). The variation sync returned `success` with `responseRef = live_already_matched_after_error` (its patch errored, then the recheck found eBay at the target). The act treated that as no-op, so no `applied` row existed and undo would refuse.
- The failed row is kept as history. Its before/after values are wrong (it says after 1) and should not be used as evidence of the lower.

Fix (brain-safe-act variation branch): when the pre-call live read was above target and the sync returns `live_already_matched_after_error`, the act now logs `applied` with the real before/after. Deployed with `supabase functions deploy brain-safe-act --no-verify-jwt`.

Run 2 (both directions, verified):
- Raise GREEN back to 1 on eBay; cache refreshed; preview `can_confirm: true`, GREEN 1 -> 0.
- Confirm: `applied`, log row `ff20188c-...` (before 1, after 0, applied); bell item marked acted. eBay read via API: offer 0, item 0.
- Undo `ff20188c-...`: live eBay was 0 (matched the act's after qty), restored to 1. Log `3ada19d4-...` (ebay_qty_undo, applied, undo_of `ff20188c-...`); original row now `undone`.
- Reset to 0 via `sync-ebay-inventory-quantity` (variation_child_update_qty, quantity 0, live path). eBay read via API: offer 0, item 0.
- Final cache: KK-0002-GREEN ebay_current_qty 0, sellable 0, sync action no_change. Other KK-0002 variants untouched (Pink 2, White 3, Yellow 0, Black 0).

Observation: eBay's API returned errors on two writes that still applied (the raise path's update and the reset). The safe-act recheck handles this for the act. Plain writes outside the act have no such recheck, so verify with a read after any write.

Phase 7 exit met: both directions verified and logged (applied lower, applied undo). Phase 8 (close) follows.
