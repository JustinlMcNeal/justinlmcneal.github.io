# Title and listing text optimizer (plan 49)

## Summary

Nightly job that improves eBay titles and descriptions for settled profit. It drafts one field per listing, checks the text, writes at most 3 listings a night without Confirm, judges each change on true profit, restores losers and keeps winners as champions. Plan: `docs/plans/brain/49-listing-text-optimizer/README.md`.

## Current Status

- [x] [DONE] Code: `brain-safe-act` mode `listing_auto` (phase 4) and `brain-ebay-pulse` mode `listing_text_optimize` (phase 5).
- [x] [DONE] Cron files written, not run: `supabase/SETUP_LISTING_TEXT_OPTIMIZE_CRON.sql`, `scripts/supabase/schedule-listing-text-optimize-cron.mjs`.
- [ ] [TODO] Phase 6: apply migration `20270234`, deploy both functions, dry run writes nothing.
- [ ] [TODO] Phase 7: live smoke with `is_test`, flag `ebay_listing_text_auto` on, cron scheduled.

## Flow

1. Cron `brain-listing-text-optimize-daily` (`0 8,9 * * *` UTC, `x-cron-secret`, timeout 120000) posts `{"mode":"listing_text_optimize"}` to `brain-ebay-pulse`. Only the run that is 4 AM ET proceeds; the other returns `skipped: "not_eastern_run_hour"`.
2. **Settle:** `brain-safe-act` `listing_auto` `{ action: "settle" }` closes out experiments that ended. `revert` or early harm restores the old text only if live text still equals ours; `keep` stores a champion and rests 14 days; `inconclusive` rests 14 days; a challenger that loses restores the champion and records the lost fingerprint. Restores need only the kill switch.
3. **Gate:** kill switch `acts_enabled`, `act_type_enabled.ebay_listing_text_auto`, `daily_caps.ebay_listing_text_auto` (default 3, never above 5) and `usage_week_pct` known and below 70. A closed gate means no drafts tonight (not a failure).
4. **Pick:** active single-SKU eBay listings with `ebay_do_not_list` false (fail closed, plus the deny codes), not site-only backorder, no `ebay_item_group_key`, sellable stock above 0, no open real experiment, no forward text revision in 14 days, and no resting champion on the chosen field. Rank: lowest eBay score, then lowest 90-day settled profit per unit, then champions due for a challenge.
5. **Write:** one `listing_auto` `{ action: "write", product_id }` per pick until 3 writes or 6 calls. `listing_auto` reads `get_item`, skips `edited_elsewhere`, drafts title first (description when the title champion rests or the title draft is refused), validates, writes ONE field, reads it back and starts one title-lever experiment. A refused title draft retries the same SKU once on the description.

Never price, ads, images, aspects or quantity; never end or delete a listing; no scraping; no buyer names.

## Draft checks

Refused when: empty or unchanged; title over 80 characters (trimmed on a word boundary first); deny-list phrases; IP/VeRO terms (brands, licensed characters, "genuine Apple", car brands, military, replica coins; `matchIpRisk`); a word repeated more than twice; ALL CAPS words; promotional claims; URLs, phones or emails; HTML in a title; a material, size, color or count word not in the product data or live text; a fingerprint that already lost or equals the champion. Rules: `supabase/functions/_shared/listingTextOptimizeCore.ts`.

## Caps and flags

| Setting | Meaning |
|---|---|
| `brain_settings.acts_enabled` | Kill switch. Off stops writes and restores. |
| `act_type_enabled.ebay_listing_text_auto` | Seeded false; turned on after the live smoke (phase 7). |
| `daily_caps.ebay_listing_text_auto` | 3 per ET day (auto-raise only if needed, never above 5). |
| `usage_week_pct` | Unknown or at least 70: no new drafts; settle still runs. |

The manual `ebay_listing_text` flag, cap and the plan 14 preview, Confirm and Undo path are unchanged.

## Health

- A run failure (settle, gate read, pick read, 401/403 or 5xx from `listing_auto`), a read-back mismatch after a write, or 3+ model or validation failures in one run writes ONE health decision and bell per ET day (dedupe `listing-text-optimize-fail:<eastern_date>`). A failed note never changes a listing result.
- Read-only checks: `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-text-optimizer-check.sql --split`
- Trials: `brain_listing_text_trials` (status `live`, `refused`, `failed`, `readback_failed`, `restored`, `lost`); champions: `brain_listing_text_champions`.

## Manual runs

- Dry run (settle and writes previewed through `listing_auto` dry_run; `get_item` reads only, nothing written, no hour check): POST `brain-ebay-pulse` with `{"mode":"listing_text_optimize","dry_run":true}` using the cron secret, the service key or an admin session.
- Real run outside 4 AM ET: `{"mode":"listing_text_optimize","force":true}` with the cron secret or the service key only (an admin session gets 403).
- Schedule (phase 7 only): `node scripts/supabase/schedule-listing-text-optimize-cron.mjs` (`--dry-run` prints the SQL with secrets masked).

## Rollback

1. Turn `act_type_enabled.ebay_listing_text_auto` off (settings_update) to stop new writes at once.
2. Restore any live trial text if needed: `listing_auto` `{ action: "restore", trial_id }` (only when live text still equals ours).
3. Redeploy `brain-safe-act` and `brain-ebay-pulse` without the plan 49 modes if needed.
4. `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-text-optimizer-rollback.sql` (unschedules the cron, drops both tables, removes the flag and cap).

## Verification Steps

- [ ] `node scripts/brain/49-listing-text-optimizer-selftest.mjs`, `...-p4-selftest.mjs` and `...-p5-selftest.mjs` exit 0.
- [ ] Unauthenticated `listing_auto` returns 401; an admin real run of `listing_text_optimize` returns 403.
- [ ] Dry run writes no trial, act, decision or bell rows.
- [ ] `cron.job` shows `brain-listing-text-optimize-daily` active; crons 96, 97 and 113–116 unchanged.

## Risks / Concerns

- [ ] [RISK] eBay may penalize frequent revisions: kept to one forward revision per listing per 14 days and 3 writes a night.
- [ ] [RISK] A model draft can be wrong: validation refuses unsafe or inaccurate text and there is no template fallback.

## Data-based experiment stops (plan 67)

Text experiments close on data (40 clicks for titles, 200 views for descriptions). Settle reads the new close reasons: target_keep crowns a champion; neutral_keep and not_enough_traffic leave the text live, not champion, not lost. See [experiment-data-stops.md](experiment-data-stops.md).

## Family listing learning (plan 64)

A text keep teaches the listing's product-type family; siblings get an adapted change on their own turn under a harm watch, sharing this optimizer's nightly cap. See [family-listing-learning.md](family-listing-learning.md).
