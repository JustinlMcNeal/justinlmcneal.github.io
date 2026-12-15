# Plan 37 cashflow forecast - phase 5 evidence

**Date:** 2026-12-15 (~1:47 AM ET). Covered by t208u approval + Auto-run-gated on.

## Apply

- `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270224_v_brain_cashflow_30d.sql` -> APPLIED
- `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270224b_brain_settings_cash_alerts.sql` -> APPLIED
- Grants: anon SELECT on `v_brain_cashflow_30d` = **false**; authenticated SELECT = true (admin-gated view).
- `brain_settings.cash_alerts_enabled` = **false**; `alert_runway_days` = 30.

## Deploy

- `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` -> Deployed.
  - Note: local `supabase/config.toml` has an uncommitted `[inbucket]` -> `[local_smtp]` rename that CLI 2.72.4 rejects. Deployed with `--workdir` pointing at a temp copy (HEAD config.toml + current supabase/functions); the repo file was not touched.
- `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` -> PASS 401.
- Function count: 98 before, 98 after (unchanged).

## Dry forecast (`--mode cashflow --dry-run`)

HTTP 200, `mode: cashflow`, `dry_run: true`, `read_only: true`, `written: 0`, label "Contribution, not cash in the bank."

| Column | Value |
|---|---|
| report_label | not_a_bank_balance |
| orders_30d | 9 |
| null_profit_orders_30d | 0 |
| trailing_profit_cents | 3121 |
| run_rate_cents_per_day | 104.03 |
| planned_items / planned_qty | 14 / 149 |
| planned_cny / cny_per_usd | 1033.94 / 7.21 |
| planned_parcel_cents | 14340 |
| tools_cents_30d / rows | 0 / 0 |
| restock_suggested_cents | 0 |
| cash_out_cents | 14340 |
| coverage_days | 0 |
| safe_parcel_cap_cents | 1560 |
| gate $100 / $150 / $200 gap | 6879 / 11879 / 16879 (none met) |

## Afford answer: $500 parcel

Body `{"mode":"cashflow","dry_run":true,"amount_cents":50000,"kind":"parcel"}` -> **refuse**: "$500.00 is over the safe cap $15.60 by $484.40." (read_only, no order placed).

## No-fire check

- brain_decisions 339 before / 339 after; brain_notifications 221 before / 221 after. Zero rows written, no bell, no decision.
- cash_alerts_enabled still false. No Plaid/bank call, no supplier order, no marketplace write, no spend, no push to main.

## Housekeeping

- PHASES.md was found truncated to 0 bytes at 1:44 AM (during the phase 4 mark/chain). Restored from HEAD with phases 1-4 Done (2026-12-15); phase 1 findings live in README.
