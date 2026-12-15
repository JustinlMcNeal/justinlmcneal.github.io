# KK Brain seasonal engine — EVIDENCE

## Phase 13 (apply, deploy, push)

- Marked Done in the local checkout: `20270219` + `20270219b` applied, RLS_AUDIT_PASSED; brain-ebay-pulse deployed, unauth 401, function count 98 unchanged; pushed `ffdac93` to main.
- Live view contract: `node scripts/brain/32-seasonal-engine-sku-view-selftest.mjs --live` (see below).
- Live `v_brain_sku_in_season` columns include `sku`, `code`, `seasonal`, `in_season`; `node scripts/brain/32-seasonal-engine-sku-view-selftest.mjs --live` 16/16 (local checkout).

## Phase 14 (live calendar evidence) — 2026-12-14 ET

Open seasons on 2026-12-14 (`v_brain_season_open`):

| slug | in_window | in_lead | post_season | themed_share_pct |
|---|---|---|---|---|
| christmas | true | false | false | 25 |
| valentines | false | true | false | 25 |
| winter_beanie | true | false | false | 25 |

Phone save test (Justin, Seasons page, season_upsert):

- 23:45:13 ET: christmas themed share 25 -> 30. Decision `92cd8ad7-847b-4e74-9eca-edd9c80cb3e4` (lever season, actor admin, "phone season_upsert").
- 23:45:23 ET: christmas themed share 30 -> 25. Decision `5d361a7c-1b4b-4cd2-8875-b6059dae50c0` (lever season).
- `brain_seasons.christmas` themed_share_pct is back to 25 (updated 23:45:23 ET).

season_tilt bells (season_scan for ET 2026-12-14, dry run first, then live; 3 written, one per open season):

| slug | bell id | decision_id | dedupe_key |
|---|---|---|---|
| christmas | `a9aa521a-77f3-4c54-a2fb-db3c6ee089af` | `60ac4c50-136c-40aa-8120-c6f5bf3f7771` | season:christmas:2026-12-14 |
| valentines | `9ea103ee-124e-4241-895a-f9f9fc262cb7` | `e859f16d-ba9e-4aba-abcd-7c5f9caabb89` | season:valentines:2026-12-14 |
| winter_beanie | `af0b1195-d201-4dfc-9abc-41d84ad36b13` | `a90a2719-6a02-4b0b-9813-57a0a4e0f9ef` | season:winter_beanie:2026-12-14 |

No title, ad, bundle, parcel, or listing write. No customer email/SMS/push. No brain_decisions deleted.