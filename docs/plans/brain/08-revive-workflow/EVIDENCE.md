# KK Brain revive workflow — EVIDENCE

## Phase 8 — Apply board view, SQL self-test & candidates read (GATED)

Recorded 2026-12-07 by Smojo (Auto-run-gated: on; internal DB only — zero deploys, zero eBay/marketplace calls, zero manual rows).

- **Apply:** `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261221_brain_revive_board.sql` → `APPLIED ... (rows=0)`. `public.v_brain_revive_board` is live. (No `supabase db push`.)
- **Self-test:** `... --file scripts/supabase/brain-revive-selftest.sql --expect-error brain_revive_selftest_passed` → `PASS: ... rolled back with expected message: brain_revive_selftest_passed`.
- **RLS audit:** `... --audit-rls brain_experiments --views v_brain_revive_board` (the script requires a table arg before `--views`, so the underlying `brain_experiments` table was audited too) → view has `security_invoker=true`; anon/PUBLIC denied, authenticated SELECT-only; non-admin authenticated SELECT returns 0 rows; REST anon probe HTTP 401 on both → `RLS_AUDIT_PASSED`.
- **Live candidates:** `... --file scripts/supabase/brain-revive-candidates.sql --split` → **11** 90d-quiet, in-stock, aged active eBay listings (worst `ebay` score first):

| SKU | Name | Age (d) | Sellable | eBay score |
|---|---|---|---|---|
| KK-0039 | Cherry Necklace | 177 | 3 | 25.91 |
| KK_0064 | Blue Bell Flower Charm Keychain | 172 | 4 | 34.09 |
| KK_0066 | 8-Ball Dice Charm Keychain | 177 | 10 | 34.09 |
| KK-0008 | Pear Drop Glitter Charm | 177 | 4 | 34.09 |
| KK-0010 | Vintage Celtic Chain Bracelet | 172 | 3 | 34.09 |
| KK-0028 | Brass D Ring x3 | 177 | 2 | 34.09 |
| KK-0032 | People Pin | 177 | 4 | 34.09 |
| KK-0059 | Yogurt Cup Charm Keychain | 172 | 30 | 34.09 |
| KK-0001 | Ribbed Knit Earflap Beanie | 173 | 2 | 38.18 |
| KK-0002 | Mini Tote - Heart Embossed | 172 | 7 | 38.18 |
| KK-0006 | Celestial Round Bag | 172 | 1 | 38.18 |

- **Guards confirmed:** cross-check query on `products` for these 11 codes → `ebay_do_not_list = 0`, non-active `ebay_status = 0`; all `sellable_qty > 0` (0 OOS); min GREATEST listing age 172d (0 `<90d`-new); all `sales_30d = sales_90d = 0`.
- Note: KK-0001 (beanie) is a seasonal SKU — Revive's `season` lever hold/skip logic applies when it reaches step 7. Nightly cap of 5 means first pass would cover KK-0039 → KK-0010 (score ASC, sku tie-break).


## Phase 9 — Deploy `brain-ebay-pulse` (2026-12-07, Smojo, Auto-run-gated)

- Pre-deploy: `brain-ebay-pulse` ACTIVE **v7** (updated 2026-12-07 19:36:50 UTC); repo HEAD `66ce1c3557886ed5647d955d3a09d4b573fbb604` (rollback reference). No `functions download` run.
- `supabase/config.toml` `[functions.*]` count: **17**, no diff to config.toml (no function added).
- Deploy: `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` → exit 0 (uploaded `_shared/brainReviveCore.ts` et al.). Post-deploy: ACTIVE **v8** (2026-12-08 00:35:32 UTC).
- 401: `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` → `PASS: unauthenticated POST brain-ebay-pulse -> 401`.
- Cron: `cron.job` jobid 111 `brain-experiment-eval-daily` (`0 7,8 * * *`, active) command contains `"auto_revert":false` (true), `"auto_revert":true` absent.
- Zero eBay calls, zero cron/function adds.


## Phase 10 — Live `dry_run` & `is_test` revive smoke (2026-12-07, Smojo, Auto-run-gated)

Deployed `brain-ebay-pulse` v8. Zero eBay / `ebay-manage-listing` calls, zero real-listing touches, zero `brain_decisions` DELETEs.

**1. Dry run** — `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate --dry-run` → HTTP 200, `revive`: cap 5, scanned 27, proposals 5 (cap held, over_cap 6), propose_ends 0, blocked {out_of_stock 3, sold_90d 2, sold_30d 2, listing_too_new 9}, `rows_written: 0`. Worst score first: KK-0039 (25.91; step 1 price skipped `cost_unknown` → step 2 bundle), then KK-0008, KK-0010, KK-0028, KK-0032 (34.09, sku ASC). Row counts before/after identical (brain_experiments 1, brain_decisions 41, brain_notifications 39). Source `v_brain_sku_in_season` = missing (fail-open, Plan 32 not built).

**2. `is_test` lifecycle smoke** — 6 invokes of `{"mode":"evaluate","include_test":true,"auto_revert":false}` (auto_revert_executed false every time, revive_error null). Target KK-0039:
- #1 step 2 `bundle` proposal (decision + experiment + bell, `smoke-` keys). Bell dismiss (`dismissed_at`) → decision `dismissed/owner_dismiss` → experiment `cancelled` (unlock works).
- #2 step 3 `image` (`images`→`image` canonical) → dismissed; #3 step 4 `title` → dismissed; #4 step 5 skipped `no_margin_for_min_2pct_ad` → step 6 `ship_offer` → dismissed.
- #5 `propose_end` written with trailing skips stamped (7 `not_seasonal_sku`, 8 `no_quality_complaints`); package tried 0 / owner_dismissed 4 / skipped 8, `restock_recommendation: stop_restocking`, fire-sale eligible false (`cost_unknown`).
- #6 idempotency: propose_ends 0, rows_written 0; propose_end decisions for KK-0039 stayed at 1.
- Other candidates got `is_test` step-1 proposals (cap 5/run), as expected.
- Isolation: `v_brain_revive_board` 0 rows (excludes `is_test`); live counts unchanged (non-test experiments 0, decisions 37, non-smoke bells 39). All 15 smoke bells `created_for_date = 2000-01-01`; 0 today-dated. After the smoke, all open smoke bells were dismissed (0 open smoke bells, 0 open `is_test` revive decisions/experiments); 15 closed `is_test` experiment rows kept (no deletes, per Plan 05 events FK).

**3. Drift** — `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-check.sql --split` → all 7 checks `drift: 0` (do_not_list_revive_leak, propose_end_without_trials, duplicate_propose_end_decisions, propose_end_bad_dedupe_key, duplicate_propose_end_stamps, open_revive_step_on_oos, smoke_bell_not_parked); board summary empty (0 live revive rows).
