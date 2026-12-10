# Brain 1.0 runbook: daily, weekly, monthly

**Plan:** [`20-brain-1-0-close`](../plans/brain/20-brain-1-0-close/README.md) phase 7 · **Written:** 2026-12-09 (America/New_York) · audit [`brain-1-0-audit.md`](brain-1-0-audit.md) · sweep [`brain-1-0-sweep.md`](brain-1-0-sweep.md) · advisor [`brain-advisor.md`](brain-advisor.md) · usage [`USAGE.md`](../plans/brain/01-foundation/USAGE.md) · do-not-list [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md)

## Summary

How Brain 1.0 (eBay + KK site, plans 05–20) is kept running after close. Daily checks are **light** (USAGE: they keep running above 70%). The weekly Advisor digest is **heavy** and skips at 70% or when usage is unknown. The monthly pass reviews the function cap, the do-not-list, and usage.

This runbook adds **no cron**, no edge function, no table, and no migration. The existing pg_cron jobs (see the sweep) and the existing Windows task are the only schedules.

## Rules for every check

- SQL goes through `node scripts/supabase/brain-exec-sql.mjs --file ...` (read-only here). Never `supabase db push`.
- A query error is a **gap**, not a zero and not a clearance. A missing ops file or a missing script is a gap, not a pass.
- **Do-not-list fails closed.** Read `products.ebay_do_not_list` directly; proceed only when it is exactly `false`. `loadEbayDoNotListProductIds` returns an empty set on lookup error; that is not clearance.
- **Settled profit** is Orders-page profit only: `finance_status` `complete` or `estimated_no_ad_fee` (PROFIT-SOT). Skip `is_test` rows.
- Never relist or optimize an `ebay_do_not_list` SKU onto eBay. Backorder / hack-order SKUs stay KK site only.
- Never print secret values, `.env`, or the dispatch config.
- Stays human: ending a listing, supplier payment, spend, gate raises, do-not-list acts, backorder SKUs on marketplaces.

## Daily (light)

Runs even when weekly usage is at or above 70%.

| # | Check | How | Pass | Gap / action |
|---|---|---|---|---|
| D1 | Crons ran | Existing pg_cron jobs: `brain-pulse-heartbeat-8am-et`, `brain-notifications-build-7am-et`, `brain-sku-score-nightly`, `brain-experiment-eval-daily`, `ebay-sync-finances-daily` (list in the sweep) | Bell and score rows dated today | A missing run is a gap: report it, do not add a cron |
| D2 | Stock / OOS | Bell themes `stock_sync` and `restock`; `scripts/supabase/brain-restock-check.sql` | No unexplained OOS on a live listing | Flag to Justin; restock qty raises stay owner-approved |
| D3 | Do-not-list | SELECT `products` where `ebay_do_not_list` is not exactly `false`; join to any new `brain_act_log` or live eBay listing | Zero acts or live listings on a non-`false` row | Any hit: stop acts, tell Justin. A query error is a gap |
| D4 | Bell | Open `pages/admin/brain.html` (Edge) or read today's `brain_notifications` by theme | Items reviewed; no stale `proposed` decision past its window | Dismiss or act through the existing page; never auto-act |
| D5 | Kill switch | `scripts/supabase/brain-settings-check.sql` | `acts_enabled` is what Justin last set; `fail_streak_limit` intact | If it flipped unexpectedly, leave it and tell Justin |
| D6 | Support drafts | `scripts/supabase/brain-support-check.sql` | Drafts awaiting Justin are surfaced | Drafts only; never send customer email |

## Weekly (heavy: Advisor)

Copied from plan 18's README and [`brain-advisor.md`](brain-advisor.md). The only weekly trigger is this `send.ps1` task, run from the repo root. No pg_cron, no new function.

```powershell
powershell -NoProfile -File scripts/kk-crew-dispatch/send.ps1 -Task "Do KK brain/advisor weekly digest. Follow docs/ops/brain-advisor.md exactly. Heavy, suggestions only. First read brain_settings.usage_week_pct: if null or >= 70, skip and write zero rows. Then load the advisor packet (brainAdvisorInputs.ts loadAdvisorInputs): if it throws, stop and report Blocked; if quiet_week is true, skip and write zero rows. Otherwise write one digest (process, tools, gate raises as sentences, usage and cost, what worked and what failed) plus one advisor bell with its decision_id. No setting or gate changes, no marketplace writes, no spend, no email or push, no deploy, no cron."
```

- **Schedule (existing, not added here):** Windows Scheduled Task **"KK Advisor Weekly"** on Justin's PC, every Sunday 1:30 AM ET, after the weekly usage reset. Disable with `Disable-ScheduledTask -TaskName "KK Advisor Weekly"`; re-enable with `Enable-ScheduledTask`.
- **Skip rules (zero rows):** `usage_week_pct` null or >= 70; packet `quiet_week` true; `loadAdvisorInputs` throws (report Blocked, never treat as quiet). No empty digests.
- **Weekly check:** Monday, confirm exactly one new `brain_advisor_digests` row + one `advisor` bell with `decision_id` for the week, or a one-line skip reason with zero rows. HTTP 200 from `send.ps1` means accepted, not done.
- **Gap (2026-12-09):** the only published digest is plan 18's proof row (`c1a833de-23ae-4b13-965c-d8e21614f40e`, bell `payload.is_test` true). No scheduled weekly digest has published yet; the first scheduled run is Sunday 2026-12-13. Until a scheduled run publishes or logs a skip, the weekly section is unproven.
- Also weekly (light): glance at settled profit (Orders-page, `complete` / `estimated_no_ad_fee`) versus the $100 / $150 / $200 FISCAL gates. Gate raises are sentences for Justin, never written to settings.

## Monthly

| # | Check | How | Pass | Gap / action |
|---|---|---|---|---|
| M1 | Function cap | `supabase functions list --project-ref yxdzvzscufkvewecvagq` (read-only) versus repo `supabase/functions/` folders and `supabase/config.toml`; compare to the sweep | Deployed count at or under 100 (98 on 2026-12-09, 2 free slots) | A list error is a gap. Retirement needs Justin; never delete here |
| M2 | Do-not-list list | SELECT every `products` row with `ebay_do_not_list = true`; compare to [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md) (5 rows on 2026-12-09) | DB and doc match; no act or live eBay listing on those SKUs this month | Mismatch: update the doc or ask Justin; never unflag a SKU yourself |
| M3 | Usage | `brain_settings.usage_week_pct` trend (26.20 on 2026-12-08) and where the Super pool went | Under 70% most weeks; heavy work shed first when over | If light work is at risk, tell Justin (USAGE) |
| M4 | Audit coverage | Every applied `brain_act_log` row this month has a `decision_id` whose `brain_decisions.is_test` is false (same rule as phase 12 `brain-1-0-window.sql`) | Zero unaudited marketplace writes | A query error is a gap, not zero |
| M5 | Crons and secrets | SELECT `cron.job`; `supabase secrets list` (names only) versus the sweep | No new unexplained job or secret name | Report; delete nothing |

## Out of scope

- [ ] No cron, no scheduled job, no new Windows task (the existing "KK Advisor Weekly" task is the only weekly schedule).
- [ ] No marketplace writes, spend, customer email, or push from this runbook.
- [ ] No setting or gate changes outside an owner-approved drill.
- [ ] No deletes of functions, crons, secrets, or `brain_decisions` rows.

## Update log

### 2026-12-09

- [x] Phase 7: wrote daily (light), weekly (Advisor, copied from plan 18), and monthly (cap, do-not-list, usage) sections. Weekly gap recorded: no scheduled digest published yet. No cron added.
