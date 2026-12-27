# Plan 73 evidence (phase 4)

Live checks ran 2026-12-27 from the local repo against the production database. Migration `20270262_brain_parcel_draft.sql` is applied. `brain-ebay-pulse` was deployed so `parcel_draft` could be dry-run. `auto_draft_enabled` was false during this dry run and was turned on later in phase 5.

## Cover v2 rows (with inbound)

Service-role read of `brain_restock_cover_v2(3650)` with inbound > 0:

| code | inbound_units | suggested_qty |
|---|---:|---:|
| KK-1055 | 15 | 1439 |

KK-1054 and KK-1056 are ordered too, but they had 0 sales in 90 days, so cover v2 does not return them (same sales join as v1).

The SQL script connects as `postgres`, and `v_brain_sku_inbound` hides rows unless `auth.role()` is `service_role` or `is_admin()`. As service role the view returned 16 inbound rows. The deployed function uses the service role.

## Crew diff against the current plan

`parcel_draft` dry run, HTTP 200:

- dry_run true
- auto_draft_enabled false
- acts_enabled true
- written 0
- would_write 0
- inserts 0, updates 0, removes 0
- notes: sql soft_cap_usd=32.01; dry_run: zero writes

Plan rows after the dry run: 3 ordered manual, 4 planned manual, 14 removed manual. No brain rows. Incoming parcels: 0.

## Needs-data list

| code | name | sold 30d | sold 90d | on hand | suggested qty | missing |
|---|---|---:|---:|---:|---:|---|
| KK-0035 | Claire Black Cat Beanie | 0 | 2 | 0 | 2 | ¥ price, weight |
| KK-0016 | Fuzzy Beanie | 4 | 7 | 5 | 4 | ¥ price, weight |
| KK-0046 | Positive Poo – Tiny Motivator Plush | 2 | 2 | 3 | 2 | ¥ price, weight |

## Provisional landed cost of the 3 rows ordered 2026-12-22

Calculated 2026-12-27 with `provisionalLanded` and the fallback shipping model (fixed 300 CNY, 55 CNY/kg, volume 1.25, FX 7.21). Not written to `provisional_landed_usd` (still null).

| code | qty | provisional landed USD/unit |
|---|---:|---:|
| KK-1054 | 12 | 3.19 |
| KK-1055 | 15 | 1.78 |
| KK-1056 | 30 | 1.74 |

Estimated parcel shipping: 407.66 CNY, about 56.54 USD. The rows are attached to incoming parcel `Parcel 2026-12-10` (id `efcd39e3-4827-4268-8385-339fc66402ba`), ordered 2026-12-22, no tracking.

| title | qty | code |
|---|---:|---|
| Genuine Cowhide AirTag Key Ring Holder (logo-free) | 12 | KK-1054 |
| Brotherhood of Knights Crusader Challenge Coin | 15 | KK-1055 |
| Crucifixion / Resurrection Christian Challenge Coin | 30 | KK-1056 |

## Do-not-list / frozen / backorder check

Cover v2 excludes `ebay_do_not_list`, `site_only_backorder`, and frozen codes KK-0025, KK-0034, KK-0034B, KK-0054, KK-0067, KK-0069, KK-0067-0069B, KK-0067B. The dry-run needs-data list contains none of those codes.

## Suites

| Suite | Result |
|---|---|
| `node scripts/brain/73-draft-merge-selftest.mjs` | 14 passed, 0 failed |
| `node scripts/brain/73-incoming-selftest.mjs` | 9 passed, 0 failed |
| `node scripts/brain/73-draft-writer-selftest.mjs` | 10 passed, 0 failed |
| `node scripts/brain/brain-restock-selftest.mjs` | 25 passed, 0 failed |
| `node scripts/brain/31-parcel-automation-selftest.mjs` | 59 passed, 0 failed |
| `node scripts/brain/37-cashflow-forecast-p2-selftest.mjs` | 40 passed, 0 failed |
| `node scripts/brain/63-activity-choices-p3-selftest.mjs` | 68 passed, 0 failed |
| SQL selftest `brain-parcel-draft-selftest.sql` | rolled back with `brain_parcel_draft_selftest_passed` |
| `node --check` on changed admin JS | pass |
| unauthenticated POST brain-ebay-pulse | 401 |

Signed-in Plan Next Parcel / Incoming fixture proof is still open.
## Phase 5 live run (2026-12-27)

- Incoming parcel `Parcel 2026-12-10` created. All 3 ordered manual rows linked (linked = 3).
- `auto_draft_enabled` is true.
- Real `parcel_draft` run, dry_run false: HTTP 200, written 0, would_write 0. Needs data unchanged: KK-0035, KK-0016, KK-0046, each missing ¥ price and weight.
- After the run: 3 ordered manual, 4 planned manual, 14 removed manual, 0 brain rows.
- GitHub Pages had not published the Incoming tab yet at 10:50 AM ET. Live `parcelImports.html` still listed Upload, Review, Map, CPI, History, and Plan only. Last-Modified was 10:38 AM ET, before the 10:48 AM ET merge.
- Signed-in Plan Next Parcel / Incoming fixture proof is still open.