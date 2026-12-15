# Phase 5 evidence — books and tax (read-only)

**Date:** 2026-12-15 (ET) · **Phase:** 5 (apply, deploy, read-only evidence)

## Apply + checks

- Applied `20270223_v_brain_true_pl.sql` and `20270223b_brain_tax_year.sql` via brain-exec-sql.
- `36-books-and-tax-check.sql`: grant drift 0, security_invoker true (both views), bad report_label rows 0 (24 months), unmapped categories 0, bad disclaimer rows 0.
- Anon: `v_brain_true_pl` anon/PUBLIC denied, REST anon probe 401; `brain_tax_year(int)` anon execute false.

## Deploy

- `brain-ebay-pulse` deployed. `--unauth-check` → 401. Function count 98 before and after.
- Note: local `supabase/config.toml` has `[local_smtp]` (CLI 2.72.4 rejects it). Swapped to `[inbucket]` only for the deploy, then restored the local file.

## Gate vs books (trailing window 2026-09-01 → 2026-12-15)

| Source | Orders | Cents |
|---|---|---|
| Gate `v_order_summary_plus.profit_cents` | 33 | 12527 |
| `v_brain_true_pl.gate_profit_cents` | 33 | 12527 |
| `v_brain_true_pl.books_total_cents` (`not_the_gate`) | - | 12527 (overhead 0 in window) |

By month (gate = books): Sep 6070 · Oct 2861 · Nov 516 · Dec 3080.

## brain_tax_year(2026) — Not tax advice

| Line | Rows | Cents |
|---|---|---|
| gate_profit | 155 | 97987 |
| Advertising | 1 | 2000 |
| Other | 2 | 12000 |
| Phone / Internet | 1 | 28000 |
| Platform Fees | 2 | 9500 |
| Software | 34 | 60292 |
| Supplies | 9 | 42612 |
| Website / Hosting | 3 | 19087 |
| Mileage (360 mi) | 12 | 25200 |
| books_total | - | -100704 |

Gate 2026 direct from `v_order_summary_plus`: 97987 (matches).

## Mileage dry run

- `mileage_confirm` with `dry_run: true`, `is_test: true`, 1 mile → ok, preview 70 cents at rate 70 (newest_mileage_row), written 0.
- `expenses` count 301 before and after; no row added.

## Side finding (pre-existing, not this plan)

- `public.expenses` grants anon SELECT/INSERT/UPDATE/DELETE and any authenticated user can read rows (RLS policies are authenticated-wide). REST anon probe returned 200 with []. Not changed here.
