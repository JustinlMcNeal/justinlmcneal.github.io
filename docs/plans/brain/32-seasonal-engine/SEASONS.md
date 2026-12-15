# Seasons: KK seasonal calendar defaults

## Summary

Locked default rows for `brain_seasons` (plan 32, phase 2). Seasons are data, not code: Justin edits them on the phone through mode `season_upsert`. This file is the seed source for phase 3 SQL. It applies no title, ad, bundle, or parcel tilt.

## Current Status

- [x] [DOCS] Default calendar written (2026-12-14)
- [ ] [DATABASE] Seeded into `brain_seasons` (later phase; no SQL applied here)

## Defaults

| Field | Default | Notes |
|---|---|---|
| `lead_days` | 35 | Days before `window_start` when themed parcel share applies |
| `post_season_days` | 14 | Days after `window_end` for stop-restock proposals |
| `themed_share_pct` | 25 | Phone editor accepts 25 through 50 |
| `active` | true | Except the moving-date rows below |

## Seed rows

| Key | Kind | event_on | window_start | window_end | Lead | Share | Active |
|---|---|---|---|---|---|---|---|
| `winter_beanie` | span | null | 2026-11-01 | 2027-02-15 | 35 | 25 | true |
| `christmas` | event | 2026-12-25 | 2026-11-15 | 2026-12-24 | 35 | 25 | true |
| `valentines` | event | 2027-02-14 | 2027-01-10 | 2027-02-14 | 35 | 25 | true |
| `july4` | event | 2027-07-04 | 2027-06-15 | 2027-07-04 | 35 | 25 | true |
| `halloween` | event | 2027-10-31 | 2027-10-01 | 2027-10-31 | 35 | 25 | true |
| `easter` | event | null | null | null | 35 | 25 | false |
| `mothers_day` | event | null | null | null | 35 | 25 | false |
| `back_to_school` | span | null | null | null | 35 | 25 | false |

Moving-date rows (`easter`, `mothers_day`, `back_to_school`) stay inactive with null dates until Justin sets `event_on` and the window. Do not invent their dates.

## Tags

- `winter_beanie` is tagged only for KK-0001, KK-0016, KK-0017, KK-0022, KK-0035, and only where `products.code` matches. Missing codes are skipped, not invented.
- All other seasons start with zero tags. Justin tags them on the phone.

## Open-state definitions

All dates are inclusive and compared to the run date (not a fixture date). Only active rows with non-null windows qualify.

| State | Rule |
|---|---|
| `in_window` | `window_start <= today <= window_end` |
| `in_lead` | `window_start - lead_days <= today < window_start` (the 35 days before the window) |
| `post_season` | `window_end < today <= window_end + post_season_days` (the 14 days after the window) |

- Themed parcel share applies when a season is `in_window` or `in_lead`.
- `post_season` drives `season_stop` (stop-restock) proposals only.
- A row can be open for one state at a time; overlapping seasons (for example `winter_beanie` and `christmas` in December) are each listed.

## Out of Scope

- Applying SQL, changing a live listing, ad, bundle, or site promo.
- Experiment windows: lever `season` has `windowFor("season")` null. Lead and post-season are row columns, not plan 07 windows.

## Verification Steps

- [x] Dates match the README "Fixed seeds" and "Moving dates" decisions
- [x] Lead 35, share 25, post-season 14 stated
