# KK Brain profit SOT audit — evidence

Live read-only evidence for plan [brain/25-profit-sot-audit](README.md). Links: [`PHASES.md`](PHASES.md) · [`TIEOUT.sql`](TIEOUT.sql) · [`DEFECTS.md`](DEFECTS.md)

No buyer names, emails, addresses, or keys. Ids, channel, status, and cents only.

## Phase 13 live sample (tie-out)

Run 2026-12-09 (ET) under the standing go: `node scripts/supabase/brain-exec-sql.mjs --file docs/plans/brain/25-profit-sot-audit/TIEOUT.sql --split`. SELECT only. No order updated, no Stripe fee invented, no deploy, no marketplace call.

**Result: PASS.** 15 of 15 sample rows tie out (parts `profit_cents` = `v_order_summary_plus.profit_cents`, diff 0). No estimated eBay session exists today, so the estimated-null check has no rows and no failures.

### Q1 — 15-row sample

Cents. `parts` = `v_brain_order_profit_parts.profit_cents`; `sot` = `v_order_summary_plus.profit_cents`. Components explain the total; they are not a second total. `stripe_fee_cents` is always null (no Stripe fee is stored).

| Group | Session id | Order date (UTC) | Channel | finance_status | Lines | Earnings | Sale fee | Ad fee | Label | Landed CPI | Refund | Stripe fee | parts | sot | Diff | Tie-out |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ebay_complete | `ebay_api_22-15517-63371` | 2026-12-08 | ebay | complete | 1 | 1002 | 246 | 151 | 573 | 430 | 0 | null | -1 | -1 | 0 | pass |
| ebay_complete | `ebay_api_24-15526-95082` | 2026-12-08 | ebay | complete | 1 | 964 | 224 | 111 | 0 | 161 | 0 | null | 803 | 803 | 0 | pass |
| ebay_complete | `ebay_api_05-15534-84427` | 2026-12-05 | ebay | complete | 1 | 996 | 249 | 154 | 661 | 430 | 0 | null | -95 | -95 | 0 | pass |
| ebay_complete | `ebay_api_10-15516-98367` | 2026-12-04 | ebay | complete | 1 | 1005 | 244 | 150 | 557 | 430 | 0 | null | 18 | 18 | 0 | pass |
| ebay_complete | `ebay_api_01-15528-98769` | 2026-12-02 | ebay | complete | 1 | 1075 | 244 | 180 | 563 | 209 | 0 | null | 303 | 303 | 0 | pass |
| site | `cs_live_b1FdC8mtcycsHUiHKXmHVTeiv1tMztGuW9D0iWXFnazGUSvsHQysO1Zq13` | 2026-09-16 | site | null | 4 | 3996 | null | null | 579 | 1372 | 0 | null | 2045 | 2045 | 0 | pass |
| site | `cs_live_b10IsNa5gLPYCdYdAnsnkM4ocTb7cgWIL7xkkCJ7pnZw05AitcxhM2WsgQ` | 2026-08-16 | site | null | 4 | 3794 | null | null | 618 | 1137 | 0 | null | 2039 | 2039 | 0 | pass |
| site | `cs_live_a1DWRt6wYFVeNWMu8ecEVHchLkVHbBjClwsIodIz5kgz2JzMNWcFAkdp6u` | 2026-08-14 | site | null | 1 | 1894 | null | null | 517 | 137 | 0 | null | 1240 | 1240 | 0 | pass |
| site | `cs_live_b12DyeFTzpFkfR86CqgIZIUaVIA8VhBV9LJjLoUxTigXh4P9xEGX7sE37p` | 2026-08-13 | site | null | 2 | 2293 | null | null | 524 | 196 | 0 | null | 1573 | 1573 | 0 | pass |
| site | `cs_live_b1OzyV1dFIPdUwwYQTG9B9AeQjohr94xxFV0G1DfS6Q8enuFUdgZSPPVpU` | 2026-08-07 | site | null | 2 | 3393 | null | null | 610 | 570 | 0 | null | 2213 | 2213 | 0 | pass |
| multi_line | `ebay_api_06-15248-25263` | 2026-10-01 | ebay | complete | 2 | 1975 | 405 | 116 | 550 | 519 | 0 | null | 906 | 906 | 0 | pass |
| multi_line | `ebay_api_21-14989-87664` | 2026-08-09 | ebay | complete | 2 | 1876 | 440 | 382 | 597 | 865 | 0 | null | 414 | 414 | 0 | pass |
| multi_line | `ebay_api_18-14982-21680` | 2026-08-06 | ebay | complete | 2 | 1872 | 442 | 384 | 528 | 865 | 0 | null | 479 | 479 | 0 | pass |
| multi_line | `ebay_api_07-14967-21625` | 2026-07-29 | ebay | complete | 2 | 1776 | 388 | 230 | 548 | 418 | 0 | null | 810 | 810 | 0 | pass |
| multi_line | `cs_live_b1q0NVWPzWTMujV28a11jHENSqhrbBDuHs2voHCvTfMAzbeQn7LaChRHlr` | 2026-07-28 | site | null | 3 | 3795 | null | null | 652 | 1001 | 0 | null | 2142 | 2142 | 0 | pass |

### Q2 — estimated eBay sessions

0 rows. No eBay session currently has `finance_status = 'estimated'`, so none can fall through to `v_order_financials`. Pass (vacuous).

### Q3 — summary

| Field | Value |
|---|---|
| `ebay_complete_available` | 65 |
| `site_available` | 50 |
| `multi_line_available` | 48 |
| `all_time_row_failures` | 0 |
| `win30_rows` | 9 |
| `win30_row_failures` | 0 |
| `win30_parts_total_cents` | 1118 |
| `win30_sot_total_cents` | 1118 |
| `win30_total_diff_cents` | 0 |
| `estimated_ebay_rows` | 0 |
| `estimated_ebay_non_null` | 0 |
| `overall_pass` | true |

### Notes

- Sale fee is shown for context. eBay's SALE `amount` is already net of sale fees, so the profit subtracts only the per-order ad fee, label, CPI, and refund (see README Phase 1 findings).
- Site profit is gross of Stripe fees (gap recorded in DEFECTS.md; not invented here).
- The trailing-30-day window holds 9 rows and totals 1118 cents in both views (diff 0).


## Phase 14 drift bell evidence

Run 2026-12-09 22:3x ET (standing go). Internal read plus one pulse invoke. No marketplace call, no deploy, no cron change, no order edits.

| Step | Result |
|---|---|
| `acts_enabled` before | `true` |
| `invoke-brain-pulse.mjs --mode profit_drift` | HTTP 200, `ok: true`, `broken: false`, `written: 0` |
| `acts_enabled` after | `true` (unchanged) |
| `brain_notifications` rows with `profit-drift` dedupe, before / after | 0 / 0 |

**Bell rule:** a break (any session off by more than 1 cent, a session in only one view, or 30-day totals off by more than 100 cents) writes one decision (lever `health`, `proposed`, `light`) and one bell (theme `health`, severity `action`) with dedupe key `YYYY-MM-DD:profit-drift` (ET date). This run was clean (9 / 9 sessions, 1118 / 1118 cents, diff 0), so zero new bells were inserted. **PASS.**

Response:

```json
{
  "http_status": 200,
  "mode": "profit_drift",
  "ok": true,
  "dry_run": false,
  "et_date": "2026-12-09",
  "dedupe_key": "2026-12-09:profit-drift",
  "drift": {
    "window_days": 30,
    "parts_count": 9,
    "summary_count": 9,
    "parts_total_cents": 1118,
    "summary_total_cents": 1118,
    "total_diff_cents": 0,
    "pending_count": 0,
    "sessions_off": 0,
    "sessions_missing_in_parts": 0,
    "sessions_missing_in_summary": 0,
    "max_session_diff_cents": 0,
    "session_tolerance_cents": 1,
    "total_tolerance_cents": 100,
    "broken": false
  },
  "written": 0
}
```

