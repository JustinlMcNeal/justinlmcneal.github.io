# KK Brain — restock raise acts · ops runbook

**Plan:** [`brain/30-restock-raise-acts`](README.md) · phase 15

**Phone script:** [`PHONE.md`](PHONE.md) · **Evidence:** [`EVIDENCE.md`](EVIDENCE.md) (phase 12 apply/deploy, phase 13 raise act `e6327e2f-f7a7-4ac1-8841-0be2e742c2f3` + undo act `cf77c049-cde0-4c6b-a7d8-8be1d6a25398`, phase 14 bell `63857321-d779-48ca-9701-291c95e85b34`)

## Summary

After admin stock rises, Brain can propose raising eBay qty for one listing at a time up to admin sellable qty. Justin taps Confirm on the phone raise page, and Undo puts it back. Ended listings only get a relist proposal. Do-not-list and site-only backorder SKUs never go up.

## Current Status

- [x] Live since phase 12 (2026-12-13): view `v_brain_qty_raise_candidates`, `brain-safe-act` raise modes, `brain-ebay-pulse` mode `qty_raise_scan`, page `/pages/admin/qty-raise.html`.
- [x] One-listing smoke raised and undid KK-0002-WHITE (3 → 5 → 3) on live eBay (phase 13).
- [x] Flags are off after the smoke: `act_type_enabled.ebay_qty_raise` = false, `ebay_relist` = false.

## Raise vs the plan 04 lower path

| | Plan 04 lower | Plan 30 raise |
|---|---|---|
| Bell theme | `stock_sync` | `qty_raise` |
| Where you confirm | Bell Confirm (adminNav) | `/pages/admin/qty-raise.html` |
| Modes | old lower confirm | `raise_preview`, `raise_confirm`, `raise_undo`, `relist_preview` |
| Act type | `ebay_qty_lower` (undo `ebay_qty_undo`) | `ebay_qty_raise` (undo `ebay_qty_raise_undo`) |
| Direction | Lower only | Raise only, never above sellable |

- The old lower confirm still refuses `raise_not_allowed` when the target is above cache. Never route a raise through it.
- `stock_sync` is still the lower Confirm. The raise page never lowers.

## Undo family

- Confirm logs `ebay_qty_raise`. Undo logs `ebay_qty_raise_undo`, mapped to family `ebay_qty_raise` in `ACT_FAMILY_OF` (`brainGovernorCore.ts`). It does **not** reuse `ebay_qty_undo`.
- Undo counts against the same daily cap and needs `ebay_qty_raise` on. **Undo before turning the flag off.**
- Undo refuses `live_qty_changed` if eBay qty moved since the raise, and `undo_window_expired` after 7 days. Fix those by hand on eBay.
- Undo uses `processEbayQuantityPatches` back to `before_qty`. The sync function cannot undo (it would push sellable again).

## Guards (fail closed)

- **Do-not-list:** raise and relist refuse unless `ebay_do_not_list === false`. Null or a lookup error refuses. See [`DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md).
- **`site_only_backorder`:** `checkSiteBackorderGuard` (`qty_set` / `relist`) refuses `site_backorder_refused` when flagged or unreadable. Backorder/hack-order SKUs stay KK site only. Plan 04 may still lower them toward 0.
- **Policy:** `checkBrainPolicy` runs on `raise_preview`, `raise_confirm`, `relist_preview`, and each scan candidate. A block refuses that SKU.
- **Bundles:** a virtual bundle rule with live deduction off refuses `live_deduction_off`.
- **Live patch env:** confirm and undo refuse `live_patch_disabled` unless `EBAY_ENABLE_LIVE_QUANTITY_PATCH` is the string `true`. Never print it.
- **Settings:** missing settings, `acts_enabled` not true, or the flag off refuses.

## Flags

- Resting state: `act_type_enabled.ebay_qty_raise` = **false**, `ebay_relist` = **false**. Kill switch `acts_enabled` untouched.
- To raise one listing: turn `ebay_qty_raise` on via `brain-safe-act` `settings_update`, follow PHONE.md, undo if needed, then turn it off again.
- When plan 39 is Done, turning `ebay_qty_raise` on also needs its preflight.

## Relist stays a proposal

- Status `ended`, `out_of_stock`, `withdrawn`, or `inactive` → `ended_relist_proposal` / `relist_preview` only.
- `relist-ebay-from-product` and `relist-ebay-variation-group` are never called from this plan while `ebay_relist` is false. Relisting is a separate human decision.

## `parcel_not_received` bell

- Means an approved `parcel_imports` row (`status = approved`) still has `inventory_received_at` null more than `PARCEL_RECEIVE_GAP_DAYS` (2) days after `approved_at`.
- It is propose-only with no Confirm button. It never receives stock, calls a carrier, or places an order.
- To clear it: receive the parcel in admin (`receive_parcel_import_inventory` sets `inventory_received_at`), or void it if it will never arrive.
- Carrier "delivered" timing is plan 31 (`v_brain_parcel_receive_gap`). The module prefers that view when it exists.

## Adjusting knobs

| Knob | Where | How to change |
|---|---|---|
| Daily act cap (raise + undo) | `brain_settings` `daily_caps.ebay_qty_raise` (10) | `brain-safe-act` `settings_update`. No deploy. |
| Raise bells per day | `QTY_RAISE_SCAN_DAILY_BELL_CAP` (5) in `_shared/brainQtyRaise.ts` | Edit the constant, run the p4/p9 self-tests, redeploy `brain-ebay-pulse`. |
| Parcel gap days | `PARCEL_RECEIVE_GAP_DAYS` (2) in `_shared/brainParcelReceiveGap.ts` | Edit the constant, run the p5 self-test, redeploy `brain-ebay-pulse`. |

Do not add a second settings column for the scan or gap knobs.

## Confirm no-op (plan 48 sale sync)

- Confirm recomputes sellable and route. It never trusts the bell payload.
- If sellable is already at or below live/cache qty (for example a plan 48 sale sync already pushed it), confirm refuses `already_matched` and writes nothing.

## No qty experiment

- No experiment row is opened. `windowFor` has no qty token. `THEME_LEVERS.qty_raise = "qty"` only stamps the decision. Do not invent a day count.

## Phone steps (short)

Full script: [`PHONE.md`](PHONE.md).

- [ ] Turn `ebay_qty_raise` on (`settings_update`).
- [ ] Open the bell → `qty_raise` item → raise page.
- [ ] Read Before (eBay) and After (sellable). Stop on any refusal or relist proposal.
- [ ] Tap **Confirm raise**, then check live eBay qty = after.
- [ ] If needed, tap **Undo** and check live qty = before.
- [ ] Turn `ebay_qty_raise` off **after** any undo.

## Verification Steps

- [x] Phase 13 evidence shows flag-off refusal, raise, undo, do-not-list refusal, ended → relist proposal, no relist call, lower path still `raise_not_allowed`.
- [x] Phase 14 evidence shows one `parcel_not_received` bell with `decision_id` and dedupe_key.
- [ ] Re-run `node scripts/brain/30-restock-raise-acts-p11-selftest.mjs` after any edit to the raise modules.

## Risks / Concerns

- [ ] [RISK] Leaving `ebay_qty_raise` on lets bell taps raise live eBay qty. Keep it off when not in use.
- [ ] [RISK] A raise on a variation child touches only that child. Never use `productIds` (siblings).
