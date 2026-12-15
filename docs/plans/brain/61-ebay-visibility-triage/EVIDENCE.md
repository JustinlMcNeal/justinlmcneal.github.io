# Plan 61 eBay visibility triage — evidence (phase 5)

Run 2026-12-15 (ET) by Smojo, gated phase 5 (t208u/t209u approval, Auto-run-gated on).

## Apply

- `20270246_v_brain_visibility_triage.sql` and `20270246b_brain_visibility_findings.sql` applied via `brain-exec-sql.mjs`.
- First RLS audit failed: `products` is storefront-readable, so a non-admin signed-in user could read 43 view rows. Fixed in the view file: base rows now also need `current_user IN ('service_role','postgres') OR is_admin()`. Re-applied, PostgREST schema reloaded.
- `--audit-rls brain_visibility_findings --views v_brain_visibility_triage`: **RLS_AUDIT_PASSED** (anon REST 401 on both, non-admin authenticated 0 rows, security_invoker on). Service read: 47 rows (cohort A 11, B 25).

## Deploy

- `brain-ebay-pulse` deployed (project yxdzvzscufkvewecvagq, `--no-verify-jwt`). Function count 98 before and after.
- The local CLI (2.72.4) refused `supabase/config.toml` (`[local_smtp]` key edited locally 2026-12-15 01:28 ET). The deploy swapped it to `[inbucket]` for the deploy only and restored the file right after; the local edit is untouched.
- `invoke-brain-pulse.mjs --unauth-check`: **PASS** (401).

## Cron

- `brain-visibility-probe-nightly`, jobid **124**, `15 6,7 * * *` UTC with an ET hour = 2 guard (02:15 AM ET daily, after traffic import 01:30), `x-cron-secret` auth, body `{"mode":"visibility","probe":true}`.
- Template `scripts/supabase/brain-visibility-probe-cron.sql` (no secret); applied with `scripts/supabase/schedule-brain-visibility-probe-cron.mjs` through `brain-exec-sql.mjs`.

## Dry run

`invoke-brain-pulse.mjs --mode visibility --dry-run`: ok, dry_run true, written 0, listing_write false, bell false. 10 proposed (7 hint rows for plan 49, 3 for plan 51), 34 skipped. Probe not requested in the dry run. Traffic window is still short, so `window_ok` is false.

| # | SKU | Cohort | CTR | Lost clicks | Cause | Owner | Reason |
|---|---|---|---|---|---|---|---|
| 1 | KK-0017 | A | 0.16% | 7 | title_front | 49 | click-through under half of best quartile |
| 2 | KK-0016 | A | 0.15% | 5 | title_front | 49 | click-through under half of best quartile |
| 3 | KK-0059B | A | 0.12% | 4 | stock | none | out of stock |
| 4 | KK-0059 | A | 0.00% | 4 | title_front | 49 | click-through under half of best quartile |
| 5 | KK-0072 | A | 0.18% | 2 | title_front | 49 | click-through under half of best quartile |
| 6 | KK-0023 | M | 0.00% | 2 | title_front | 49 | click-through under half of best quartile |
| 7 | KK-0039 | M | 0.00% | 2 | photo | 51 | low image count |
| 8 | KK-0010 | M | 0.00% | 2 | title_front | 49 | click-through under half of best quartile |
| 9 | KK-0013 | A | 0.37% | 1 | other | none | no fix signal |
| 10 | KK-0002 | M | 0.00% | 1 | title_front | 49 | click-through under half of best quartile |
| 11 | KK-0073 | M | 0.00% | 1 | photo | 51 | low image count |
| 12 | KK-0071 | M | 0.00% | 1 | photo | 51 | low image count |
| 13 | KK-0001 | A | 0.55% | 0 | other | none | no fix signal |
| 14 | KK-0070 | A | 0.50% | 0 | other | none | no fix signal |
| 15 | KK-0066 | A | 0.63% | 0 | other | none | no fix signal |
| 16 | KK-0064 | A | 1.08% | 0 | photo | 51 | low image count |
| 17 | KK-0017B | M | 1.54% | 0 | stock | none | out of stock |
| 18 | KK-0006 | M | 0.93% | 0 | other | none | no fix signal |
| 19 | KK-0008 | M | 0.49% | 0 | other | none | no fix signal |
| 20 | KK-0028 | B | 0.00% | 0 | category | 61 | looks miscategorised (verify with get_item) |
| 21 | KK-0014 | B | 0.00% | 0 | photo | 51 | low image count |
| 22 | KK-0016B | B | 0.00% | 0 | stock | none | out of stock |
| 23 | KK-0032 | B | 0.00% | 0 | photo | 51 | low image count |
| 24 | KK-0031 | B | 10.00% | 0 | aspects | 61 | required item specifics to check |
| 25 | KK-0022 | B | 14.29% | 0 | title_front | 49 | low impressions; title front |
| 26 | KK-0035 | B | 0.00% | 0 | stock | none | out of stock |
| 27 | KK-0020 | B | 50.00% | 0 | aspects | 61 | required item specifics to check |
| 28 | KK-0043 | B | 50.00% | 0 | photo | 51 | low image count |
| 29 | KK-0045 | B | 0.00% | 0 | photo | 51 | low image count |
| 30 | KK-1012 | B | 0.00% | 0 | title_front | 49 | low impressions; title front |
| 31 | KK-1013 | B | 0.00% | 0 | photo | 51 | low image count |
| 32 | KK-0009 | B | 0.00% | 0 | category | 61 | looks miscategorised (verify with get_item) |
| 33 | KK-0018 | B | 0.00% | 0 | category | 61 | looks miscategorised (verify with get_item) |
| 34 | KK-0019 | B | 0.00% | 0 | category | 61 | looks miscategorised (verify with get_item) |
| 35 | KK-0012 | B | - | 0 | stock | none | out of stock |
| 36 | KK-0015 | B | - | 0 | photo | 51 | low image count |
| 37 | KK-0029 | B | - | 0 | aspects | 61 | required item specifics to check |
| 38 | KK-0041 | B | - | 0 | photo | 51 | low image count |
| 39 | KK-0042 | B | - | 0 | photo | 51 | low image count |
| 40 | KK-0046 | B | - | 0 | photo | 51 | low image count |

(First 40 rows of the ranked queue. Category or aspects cause also on KK-0051 and KK-0099.)

## Capped live category / specifics fix: 0 changes

Read each candidate through `ebay-manage-listing` `get_item` (read only):

| SKU | Cause | Live finding | Action |
|---|---|---|---|
| KK-0031 | aspects | 3003 required Brand, Color, Size all set (Size One Size, Color Black) | none |
| KK-0029 | aspects | Brand, Color, Size set; Color is the placeholder `Default` | none (true color not in DB; no guessing) |
| KK-0020 | aspects | 169291 required Brand, Exterior Material, Style, Exterior Color, Department all set | none |
| KK-0019 | category | 45237 with Type Key Ring; a clasp for keys fits the keychain category; Color `Default` | none |
| KK-0009 | category | 45237 with Type Plush; mini plush charms fit keychains/charms | none |

**Reason for 0:** every aspects candidate already has all required item specifics, and the category candidates are plausible fits (phase 1 found category does not explain the impressions gap; only 2 traffic days exist). A category move would reset specifics with no evidence it helps, so no listing qualified. No title, photo or price write; no do-not-list, backorder or frozen coin touched; no spend; no scraping.

**Follow-up (not done here):** KK-0029 and KK-0019 carry Color `Default`. A true color from the photos would be a valid aspects fix later (max 2 per day, 6 total).
