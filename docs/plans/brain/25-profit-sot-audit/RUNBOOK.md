# KK Brain profit SOT — ops runbook

Plan [brain/25-profit-sot-audit](README.md) phase 15. Links: [`FEED.md`](FEED.md) · [`EVIDENCE.md`](EVIDENCE.md) · [`DEFECTS.md`](DEFECTS.md) · [`TIEOUT.sql`](TIEOUT.sql)

## Summary

There is one profit number: `v_order_summary_plus.profit_cents`. The Orders page KPI, the gate tracker view, and the phone gate feed all sum that column. Nothing recomputes it, and nothing subtracts tools from it.

## The one number

| Question | Answer |
|---|---|
| What is profit? | `v_order_summary_plus.profit_cents` per order. |
| 30-day gate totals | `v_brain_gate_tracker` sums it for the trailing 30 days on `order_date`, sliced `all`, `ebay` (`ebay_%`), and `site` (`cs_live_%` / `cs_test_%`). |
| Pending | Orders with null profit (for example eBay `finance_status = 'estimated'`). They are not in the sum. They show as a pending count, never as $0. |
| Settled eBay | `finance_status` `complete` or `estimated_no_ad_fee`. |
| Site Stripe fees | Not stored, so site profit is gross of Stripe fees (DEFECTS D6). |

## Tools are outside the number

- [ ] Remember the gate number is order profit before tools. Grok/Super, Higgsfield, and Amazon (about $40/mo) are **not** subtracted.
- [ ] To judge real take-home, subtract tools yourself by hand. Never edit the views or the feed to subtract them.
- The feed and the Orders KPI both show a tools-not-included line on every render.

## Reading the gate feed on a phone

Module: `js/admin/brain/profitSotFeed.js` (see [`FEED.md`](FEED.md)). Plan 10 `gate.js` and plan 18 mount it. Until one of them does, the same numbers show on the Orders page KPI (trailing 30 days, platform all / eBay / KK).

| Block | How to read it |
|---|---|
| All / eBay / KK site | Trailing-30-day profit for that slice, in dollars. |
| Distance to $100 / $150 / $200 | Dollars still needed to clear each gate. A cleared gate shows as cleared. |
| Pending | Orders not counted yet. If pending is high, the total is low on purpose. Wait for eBay finances to settle. |
| Tools reminder | Tools are not in the number (see above). |

Blocks are stacked, large type, no hover. Scroll top to bottom one-handed.

## What a `health` drift bell means

- **Source:** mode `profit_drift` on `brain-ebay-pulse`, run at the end of `mode:"store"` (cron `brain-notifications-build-7am-et`). Light. No marketplace call.
- **Trigger:** in the trailing 30 days, any session is off by more than 1 cent between `v_brain_order_profit_parts` and `v_order_summary_plus`, a session is in only one view, or the 30-day totals differ by more than 100 cents.
- **Writes:** one bell (theme `health`, severity `action`) and one decision (lever `health`, status `proposed`, usage_class `light`). Dedupe key `YYYY-MM-DD:profit-drift` (America/New_York date), so at most one bell a day.
- **A clean night writes nothing.** No bell means the tie-out held.

### When the bell fires

- [ ] Do not trust the gate number that day. Treat it as unverified.
- [ ] Rerun the sample read-only: `node scripts/supabase/brain-exec-sql.mjs --file docs/plans/brain/25-profit-sot-audit/TIEOUT.sql --split`.
- [ ] Rerun the check once: `node scripts/supabase/invoke-brain-pulse.mjs --mode profit_drift`. Read `sessions_off`, `sessions_missing_in_parts`, `sessions_missing_in_summary`, and `total_diff_cents`.
- [ ] Usual causes: a migration changed one view but not the other, or an eBay finance sync changed a row mid-run. Open a plan or bug doc. Do not hand-edit order or profit rows.

## Where the sample lives

- [`EVIDENCE.md`](EVIDENCE.md) — phase 13 live tie-out (15 rows, all pass, diff 0) and phase 14 drift invoke (clean, zero bells, `acts_enabled` unchanged).
- [`TIEOUT.sql`](TIEOUT.sql) — the SELECT-only query that produced it. Safe to rerun.

## Out of Scope

- Deploys, cron changes, and edits to live profit rows.
- Subtracting tools or adding a Stripe fee estimate.

## Final Status

Runbook written 2026-12-09 (phase 15). Docs only; nothing applied or deployed.
