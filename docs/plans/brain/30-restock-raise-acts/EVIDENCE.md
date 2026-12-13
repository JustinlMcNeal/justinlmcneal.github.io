# Plan 30 evidence (restock-raise-acts)

## Phase 12 - Apply, deploy, push (2026-12-13, owner go "go 30 phase 12")

- Migrations applied with `node scripts/supabase/brain-exec-sql.mjs --file` (never `db push`):
  `20270217_v_brain_qty_raise_candidates.sql`, `20270217b_ebay_qty_raise_flags.sql`.
- RLS audit: first run failed (view readable by a non-admin signed-in user, 6 rows; REST anon probe 404 from a stale schema cache).
  Fix: view now ends with `AND (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role')` (admin page and edge functions keep access; non-admin sees 0 rows). Migration re-applied.
  `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_settings --views v_brain_qty_raise_candidates` -> `RLS_AUDIT_PASSED`.
- Cap drift fixed: `daily_caps.ebay_qty_lower` 10000 -> **10**, `daily_caps.ebay_qty_raise` 10000 -> **10** (read back: lower 10, raise 10).
- Flags read back: `act_type_enabled.ebay_qty_raise` = false, `ebay_relist` = false. `acts_enabled` untouched.
- Deploys (`--no-verify-jwt`, project yxdzvzscufkvewecvagq): `brain-safe-act`, `brain-ebay-pulse` - both deployed, no 502.
- Unauthenticated POST: `brain-safe-act` -> 401, `brain-ebay-pulse` -> 401.
- Function count unchanged: 18 `[functions.*]` blocks in config.toml, 102 folders under supabase/functions.
- Selftests p4, p5, p6, p9, p11 all pass.
- View read as service role (read-only): 1 candidate, KK-0002-f9416618 Mini Tote - Heart Embossed, item 377131571269, eBay qty 3, sellable 5, variation child. (Labubu KK-1047 has a gap but its listing is ended, so it is excluded and would be a relist proposal.)
- No eBay write, no spend, no customer contact in this phase.- Push: scoped commit 302e51f on origin/main (no force; local-only commits, .vscode, todoPersonal, other plans' notes, plan 42 left out).

## Phase 13 - One-listing raise smoke (2026-12-13, owner go "go 30 phase 13")

Listing: Heart Embossed Mini Tote, variant KK-0002-WHITE (internal KK-0002-f9416618), eBay item 377131571269, route `variation_child_update_qty`. Not do-not-list, not site backorder (re-verified before start). Only this variant was touched; price stayed 19.97, no offer/ad/promo calls.

| Step | Result |
|---|---|
| Flag off, `raise_preview` | refused `act_type_disabled`, rows_written 0 |
| Flag on (`settings_update`, decision ab21025b-b6a0-4daf-b8cb-665fe04c4e2d) | `ebay_qty_raise` true, `ebay_relist` false, cap 10 |
| `raise_preview` | ok, before 3 -> after 5 (sellable 5), notification 9e9ee250-ab79-402c-b299-f038d2f1508d, decision 47389e93-0f0f-47d3-a61a-5d14bc873ffc |
| Live eBay read before | 3 |
| `raise_confirm` | applied, act id **e6327e2f-f7a7-4ac1-8841-0be2e742c2f3**, 3 -> 5, verify recheck observed 5 |
| Live eBay read after raise | 5 (offer availableQuantity 5, price 19.97) |
| `raise_undo` | ok, undo act id **cf77c049-cde0-4c6b-a7d8-8be1d6a25398**, 5 -> restored 3, original decision reverted |
| Live eBay read after undo | 3 (offer availableQuantity 3, price 19.97) |
| Flag off after undo | `ebay_qty_raise` false, `ebay_relist` false (read back) |
| `raise_preview` do-not-list product (KK-0034B, is_test) | refused `policy_blocked` (builtin:ebay_do_not_list), rows_written 0 |
| `raise_preview` ended listing (KK-1047, is_test) | refused `ended_relist_proposal`, rows_written 0; `relist-ebay-from-product` never called |
| Old lower confirm | still `raise_not_allowed` above cache on both routes (source lock in `brain-safe-act`, p11 selftest check 5); no live stock_sync bell for this SKU existed, so no live lower call was made |

The flag was turned on a second short time only to run the two DB-only refusal previews, then off again (final read-back: raise false, relist false). Daily raise cap used: 2 of 10 (raise + undo). No second listing raised, no listing ended, no experiment opened. `EBAY_ENABLE_LIVE_QUANTITY_PATCH` not printed.

## Phase 14 - Mismatch bell evidence (2026-12-13, owner go "go 30 phase 14")

Query: `parcel_imports` where `status = 'approved'` and `inventory_received_at` is null. Result: 2 rows, query ok.
- `925fb04d-44ff-4715-979c-eefda1c2fde0` (parcel 288333), approved 2026-06-09, about 187 days ago
- `dd916846-913f-4503-b76f-d9218302f813` (parcel 286377), approved 2026-06-09
`PARCEL_RECEIVE_GAP_DAYS` = 2, so both are older than the gap. Neither is invented; nothing received, no carrier call, no order.

Inserted ONE `parcel_not_received` bell (propose-only, can_confirm false, payload from the scan row builder), for the oldest parcel 288333:
- bell id **63857321-d779-48ca-9701-291c95e85b34**, theme `parcel_not_received`, dedupe_key `parcel_not_received:925fb04d-44ff-4715-979c-eefda1c2fde0:2026-12-13` (idempotent, unique)
- decision id **530506bb-b22e-44db-aa46-5bfc410b5fbf** (status proposed)
The second parcel (286377) was not belled because the phase asks for one bell.
Flags read back: `ebay_qty_raise` false, `ebay_relist` false. No eBay write, no spend, no customer contact. No SQL migration applied, no deploy, no cron.
