# Phase 10AC — Virtual Bundle Channel Qty Sync

**Status:** Complete  
**Depends on:** [037_phase_10f_live_virtual_bundle_inventory.md](./037_phase_10f_live_virtual_bundle_inventory.md), [051_phase_10t_restock_channel_followup.md](./051_phase_10t_restock_channel_followup.md)  
**Verification:** `node scripts/verify-inventory-phase10aa-virtual-bundle-channel-sync.mjs`  
**First customer:** KK-0034B (Bronze + Silver marketplace-only set)

---

## Summary

Marketplace quantity for **live virtual bundle parents** uses `virtual_bundle_available` (`MIN` of component available / BOM qty), not the parent’s zero on-hand stock. Inactive KK products stay in the channel sync candidate set when marketplace-linked (eBay active/published and/or Amazon mapped). Existing Amazon/eBay qty edges and `inventory_sale_sync_queue` are reused — no new marketplace APIs.

---

## Goal

- [x] Push live virtual parent qty = set capacity on sale hold/release, adjust, parcel receive, and component restock
- [x] Include marketplace-only inactive products (e.g. KK-0034B) in `v_inventory_channel_sync_candidates`
- [x] Keep Model A / separate-stocked parents on normal `stock − reserved`

---

## Scope

- SQL helper + candidate view
- Edge sale-queue fan-out
- Admin adjust/parcel/restock fan-out
- Ops matrix + verify script

## Out of Scope

- Website storefront changes
- FBA/AFN quantity for the bundle
- Full `sell_on_website` channel-flag system
- Changing Model A / separate-stocked bundle behavior

---

## Database Changes

**Migration:** `supabase/migrations/20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql`

| Object | Role |
|--------|------|
| `get_channel_sync_available_qty(variant_id)` | Live virtual parent → `virtual_bundle_available`; else `stock − reserved` |
| `list_live_virtual_bundle_parents_for_component(component_variant_id)` | Reverse lookup for fan-out |
| `v_inventory_channel_sync_candidates` | Uses helper for `available_qty`; includes marketplace-linked inactive products; active eBay with missing qty cache → `update_qty` |

Grants: `authenticated` + `service_role` execute on helpers; select on view. View uses `security_invoker`.

---

## Backend Changes

| Module | Change |
|--------|--------|
| `virtualBundleChannelQty.ts` | Parent list + channel qty RPC wrappers |
| `marketplaceSaleSyncAfterHold.ts` | After component enqueue, enqueue each live parent with `:bundle_parent_push` idempotency suffix and virtual qty |
| `marketplaceSaleSyncAfterRelease.ts` | Same fan-out after release restore |

Worker Amazon/eBay targets trust queued `available_qty` (unchanged).

---

## Frontend Changes

| Module | Change |
|--------|--------|
| `virtualBundleParentApi.js` | Admin RPC list parents |
| `virtualBundleParentChannelSync.js` | Sync parents after component change (no `stockAfter`) |
| `channelSyncForVariant.js` | Fan-out after adjust/parcel sync; `skipVirtualParentFanout` prevents recursion |
| `restockChannelSyncFollowup.js` | Post-restock component + parent sync + toast |
| Restock UI / checklist | Auto sync + copy updated (Phase 10T checklist remains for review) |

---

## Security / Access Control

- Helpers / view follow existing authenticated admin + service_role patterns
- No new public/anon grants
- No secrets in client modules

---

## Testing Checklist

- [x] `get_channel_sync_available_qty(KK-0034B)` equals `virtual_bundle_available`
- [x] Candidate view includes inactive KK-0034B with `ebay_sync_action = update_qty` when qty drifts / cache missing
- [x] Component → parent reverse lookup returns KK-0034B
- [x] Source files + migration needles present
- [ ] Smoke: adjust Bronze −1 with live flags on; confirm eBay/Amazon KK-0034B qty becomes `min(bronze, silver)`
- [ ] Deploy edge functions that include sale hold/release fan-out before relying on sale path in prod

---

## Deployment Checklist

- [x] Apply migration `20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql`
- [ ] Deploy edge functions using `_shared/marketplaceSaleSyncAfterHold.ts` / `AfterRelease.ts` / `virtualBundleChannelQty.ts`
- [ ] Confirm Amazon mapping for KK-0034B when FBM qty push should run (`missing_mapping` until mapped)

---

## Completion Criteria

- [x] Live virtual parents resolve channel qty from BOM capacity
- [x] Marketplace-only inactive parents appear in sync candidates
- [x] Sale hold/release enqueue parents
- [x] Adjust / parcel / restock fan-out parents
- [x] Verify script + implementation note + KK-0034B ops matrix updated

---

## Final Status

Implementation complete in repo; migration applied to linked project. Operator smoke on live marketplace qty still recommended after edge deploy.
