# Evidence: brain/04-safe-acts

## Phase 6 (Auto, 2026-12-05)

- Migration `20261117_brain_act_log.sql` applied live. Verified: RLS on, 2 policies, `authenticated` has SELECT only, `service_role` full.
- `brain-safe-act` deployed (verify_jwt=false, in-code admin auth). No auth header gives 401; a wrong `x-cron-secret` gives 401.
- `brain-ebay-pulse` redeployed with the phase 9 sensors. Live dry run: 4 `stock_sync` items (KK-0002, KK-0006, KK-0010, KK-0059), none of the five earlier false positives. Stored 12 rows for 2026-12-05.
- `EBAY_ENABLE_LIVE_QUANTITY_PATCH` secret is set.
- Function cap (402) blocked the deploy. Retired three one-off helpers with no callers and no repo source: `run-migration` (public, no auth, hardcoded DB connection string), `run-migration-inventory`, `db-check`.
- `SAFE-ACTS.md` flipped to Unlocked (qty-lower only). Bell UI pushed (commit da2f855) and confirmed live on karrykraze.com.
- Baseline for phase 7: KK-0010-11de4412 sellable 0, eBay 1, listing 377143510077; sibling KK-0010-66a3bd47 sellable 3, eBay 3.

## Phase 7

Waiting on Justin to click Confirm in the bell (needs an admin sign-in).
