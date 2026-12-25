# Bundle listing create (plan 53)

Automatic bundle pack listing on eBay and the KK site after a single is live. Plan: `docs/plans/brain/53-bundle-listing-create/README.md`.

## Flow

1. Every night at 5:30 AM ET the cron `brain-bundle-listing-create-daily` (`30 9,10 * * *`, body `{"mode":"bundle_listing_create"}`, `x-cron-secret`, timeout 120000) calls `brain-ebay-pulse`. The pulse runs only the firing that is in the 5 AM ET hour (`dry_run` or `force` skip the hour guard).
2. The pulse calls `brain-safe-act` mode `bundle_create_auto` (cron secret or the exact service key only; an admin session or no auth gets 401). The away gate runs first.
3. `bundle_create_auto` (logic in `supabase/functions/_shared/bundleListingCreate.ts`, pure rules in `_shared/bundleListingCreateCore.ts`) picks candidates:
   - open team marks in `brain_bundle_pack_marks` (status `marked`, `checking`, `held`), then
   - profit-check singles: live on eBay, `ebay_do_not_list` false, not backorder, at least one non-cancelled eBay sale in 90 days, no closed mark in the last 14 days.
4. For each candidate it checks, in order: start (single live; profit check needs a sale) → guards → summed plan 54 floor and plan 15 worth bar → holds → cap.
5. Only when every check passes does it create the missing pack shell: product (`<single code>B` for a same-item 2-pack, inactive until publish), one variant, and active `inventory_bundle_rules` (`virtual_bundle`). An existing free unlisted shell is reused.
6. Pack quantity is read only from `get_channel_sync_available_qty` for the pack variant (plan 48). Null, error or 0 holds the pack.
7. Publish goes through the existing plan 52 path (`listing_create_auto` → plan 28 preview, confirm, publish), with the go-live receive check bypassed for packs only. On success the pack product is set active on the KK site and the mark is `published`.

Never Amazon. Never ends, withdraws, reprices or relists a listing. A weak pack stays listed; revive may pick it up.

## Guards (fail closed)

| Guard | Result |
|---|---|
| Frozen adult coins KK-0025, KK-0034, KK-0034B, KK-0054 (as pack or member) | refused `frozen_coin` |
| Locked packs KK-0016B, KK-0017B, KK-0059B | refused `locked_pack` (never repriced or relisted) |
| `ebay_do_not_list` not exactly `false` on the pack or any member | refused `do_not_list` |
| Backorder / hack-order member | refused `backorder` (KK site only) |
| Open experiment on a member or the pack | refused `open_experiment` |
| Licensed / VeRO terms in title, names or specifics (plan 52 `matchIpRisk`) | refused `ip_risk` |
| Unknown member cost or weight | refused `floor_unknown` |
| Pack price not above the summed plan 54 `hardFloorCents` of member units | refused `below_floor` |
| Pack profit under $2 or under the singles sold separately | refused `not_worth_selling` |

Pack price is 90% of the singles bought separately, rounded down to x.99, then checked against the floor.

## Holds and notices

- Holds: `no_real_photos` (member real photos only, never generated), `no_stock`, `missing_required_field` (title, category, price, weight, condition, one active member variant, or a publish that came back held).
- One bell per held pack per Eastern day: theme `bundle_draft`, dedupe `bundle-listing-create-hold:<pack>:<eastern_date>`, payload kind `bundle_listing_hold` (plan 15 Confirm refuses it).
- Failed run (read or write error, publish error, unreachable safe-act): one health note per Eastern day, dedupe `bundle-listing-create-fail:<eastern_date>`.

## Caps and flags

- `act_type_enabled.bundle_listing_auto` (seeded false) must be true. `is_test: true` smoke skips only this flag and creates at most 1 pack.
- `daily_caps.bundle_listing_auto` (seeded 2); never more than 2 packs a night.
- Kill switch `acts_enabled` and away mode apply. Plan 52's `listing_create_auto` flag and cap also apply to the publish step.

## Manual runs

- Dry run (writes nothing): `brain-ebay-pulse` `{"mode":"bundle_listing_create","dry_run":true}` with an admin session or the cron secret.
- One mark: add `"mark_id":"<uuid>"`. Smoke: `"is_test":true,"force":true` (cron secret / service key only).

## Files

- `supabase/functions/_shared/bundleListingCreate.ts`, `_shared/bundleListingCreateCore.ts`
- `supabase/functions/brain-safe-act/index.ts` (`bundle_create_auto`), `supabase/functions/brain-ebay-pulse/index.ts` (`bundle_listing_create`)
- `supabase/migrations/20270238_bundle_listing_create.sql`, `scripts/supabase/brain-bundle-listing-create-*.sql`
- `supabase/SETUP_BUNDLE_LISTING_CREATE_CRON.sql`, `scripts/supabase/schedule-bundle-listing-create-cron.mjs`
- Selftest: `node scripts/brain/53-bundle-listing-create-selftest.mjs`
