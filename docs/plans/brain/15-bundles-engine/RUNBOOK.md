# KK Brain bundles engine — runbook

How Brain drafts, confirms, and undoes bundle changes on eBay. Rules here repeat the locks in [`README.md`](README.md); if they ever differ, the README wins.

## Flow

1. **Preview** — Justin opens the draft (bell / admin). `brain-safe-act` mode `bundle_preview` reads `brain_bundle_candidates()` and `products` only. It never calls eBay. It writes one `proposed` decision plus one `bundle_draft` bell (with `decision_id` and an idempotent `dedupe_key`), or a refusal with a reason and zero rows. No cron: detection runs only on open.
2. **Confirm** — a second click on the bell. Discount tune: `bundle_confirm_discount`. New pack: `bundle_confirm_create`. Workers never invoke confirm.
3. **Undo** — discount tunes only (`bundle_undo_discount`, or mode `undo` on an `ebay_bundle_discount` act row). Creates have no undo.

## Math bar (new candidate)

- Profit per sale after eBay FVF 13.25% + $0.40, the ad percent (default 10% unless `ad_rate` is sent), **one** outbound label, and landed CPI must be **>= ~$2** (`_shared/brainBundleMath.ts`).
- The bundle must also **beat two singles that each pay their own label**. Fails either test => no draft.
- The ~$4 figures in `../../ebay/01-bundles/MATH.md` are history for the shipped packs, not the bar.
- Locked packs are never repriced or relisted here: Cat Ear KK-0017B $24.99, Fuzzy KK-0016B $24.99, Yogurt KK-0059B $19.99.

## Groups left alone

- Beanies and Charms buy-2 groups stay; Brain may only tune their percent (promotion ids and members from `../../ebay/01-bundles/DISCOUNTS-AUDIT.md`).
- **Mix & match is never drafted or expanded.**
- No storewide markdowns (`set_listing_markdown` is out). Amazon bundles are out.

## Undo

| Act | Act type | Undo |
|---|---|---|
| Buy-2 percent change | `ebay_bundle_discount` | Yes. Previous percent is in `brain_act_log.before_qty` (new percent in `after_qty`). Undo writes it back with `update_volume_discount`, only while the live percent still equals `after_qty`. |
| New 2-pack listing | `ebay_bundle_create` | **None.** `no_undo: create is not reversed by ending the listing.` Undo requests refuse with `no_undo`. Taking a pack down is a manual owner call outside Brain. |

## Never end a listing

- Brain never calls `withdraw`, `delete_item`, or `delete_offer`, and no End button exists for bundle acts.
- A failed create step stops the chain and logs a `failed` act row; nothing is rolled back. A leftover unpublished inventory item / offer is fixed by hand.

## Lever and experiment window

- Discount tunes log token `bundle_discount`; `canonicalLever('bundle_discount') = 'bundle'`, and `THEME_LEVERS.bundle_draft` maps to `bundle`.
- Experiment days come **only** from `windowFor('bundle')`. Never hard-code 14 or 21.
- Creates use lever `new_bundle` (not a plan 07 experiment lever: no experiment, no window).
- One open lever per SKU (plan 07).

## Safety checks (all fail closed)

- **Do-not-list:** clear only when `ebay_do_not_list === false` for the pack and every component. Lookup error or missing row refuses. Never treat `loadEbayDoNotListProductIds` empty-on-error as clear.
- **Qty:** `get_channel_sync_available_qty` (pack variant) only. Null, error, non-number, or <= 0 refuses. Never push raw `stock`.
- **Seatbelts:** `brain_settings.act_type_enabled.<act type> = true` **and** `daily_caps.<act type>` set, else `act_type_disabled` / `daily_cap_unconfigured`. Unreadable settings refuse. No hard-coded cap.
- **Live discount read:** confirm reads the live percent first; a failed read, changed percent, or more than one 2+ tier refuses.
- Smoke rows set `payload.is_test = true`; score / profit / cover queries skip them.

## Gated steps (owner go only)

- Phase 10: apply `supabase/migrations/20270202_brain_bundle_candidates.sql` (and `20270201_brain_act_log_text.sql` if not applied) via `node scripts/supabase/brain-exec-sql.mjs --file ...` (never `supabase db push`); deploy `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`; check 401s. No new function (stays 18).
- Phase 11: one live smoke. Default is one Beanies or Charms percent change: preview -> confirm -> `get_volume_discount` read-back -> undo -> read-back. Watch for `update_volume_discount` adding a qty-1 0% rule / re-numbering tiers on these `ORDER_DISCOUNT` promotions; undo right away if eBay rejects or changes the rule. A new listing runs only if Justin names the SKU, and has no undo.


## Buy-2 percent on a RUNNING/PAUSED promo: end-and-recreate (2026-12-09)

eBay refuses discount edits on active promotions (38232: "You cannot update the promotion discount for an active promotion"; ORDER_DISCOUNT also allows only one rule, 38257). So bundle_confirm_discount and bundle_undo_discount now read the live promo first:

- RUNNING or PAUSED ORDER_DISCOUNT/VOLUME_DISCOUNT -> ebay-manage-listing action `replace_promotion_discount` (module `_shared/ebayPromoReplace.ts`).
- SCHEDULED/DRAFT -> `update_volume_discount` as before. Any other status/type -> refused, no write.

Replace order (built so a restore is just "resume the original"):
1. GET + full snapshot (stored in the act row before_text.snapshot). Refuse with no write if the live percent is not the expected one or nothing would change.
2. Pause the original (if RUNNING).
3. Create an exact copy (same name/description with the % text swapped, type, priority, image, listings, dates except start = now+5s, the one rule) with only the percent changed. If eBay refuses while the old one exists: delete the paused old one and retry; if that fails, recreate the original from the snapshot.
4. Read back until RUNNING at the new percent (8 x 4s). If it never verifies: pause + delete the new copy, resume (or recreate) the original and verify it.
5. On success delete the paused original (a failed delete is only a warning).

Every step is in the act row after_text.replace.steps. The group's live promotion id is the newest ebay_bundle_discount act row's after_text.promotion_id (no table stores the group id); unknown -> refused `group_promotion_unknown`. Undo refuses `promotion_replaced` if a later act moved the group. One act per confirm or undo. Buyers lose the discount for a few seconds during the swap.

Failure messages in the bell: "...original N% promotion was put back and verified" = safe. "...could NOT be verified back. Check Seller Hub > Discounts now." = check by hand.

Settings 2026-12-09 (owner): daily caps for ebay_bundle_discount / ebay_bundle_create / ebay_listing_text / ebay_qty_lower = 10000 (effectively unlimited; null is refused by the gate as daily_cap_unconfigured). 3-failure auto-stop kept. ebay_bundle_create stays off.
