# KK Brain listing acts: runbook

This is the operator sheet for plan 14. It covers how one listing text change gets drafted, confirmed, and undone, and how to stop everything. For the locks, see [README.md](README.md). For the phase rows, see [PHASES.md](PHASES.md).

## The flow (one SKU, one lever)

1. **Preview.** This step only touches the database. Admin calls `brain-safe-act` with `{ mode: "listing_preview", product_id, lever, after_text?, is_test? }`.
   - `lever` is exactly one of `ebay_title`, `ebay_description`, or `ebay_aspects`. Never send more than one per SKU.
   - Preview writes a `proposed` decision, a `listing_draft` bell (with `decision_id` and `dedupe_key`), and one `previewed` `brain_act_log` row (`lever`, `after_text`). `before_text` stays null until confirm.
   - The draft is a template built from `products.name` and the variant options, with no model call. Justin edits the words.
   - Preview never calls eBay.
2. **Confirm.** On the admin bell, the `listing_draft` row shows before and after. Press **Confirm change**, which sends `{ mode: "listing_confirm", notification_id }`.
   - Confirm re-checks do-not-list, the settings gate, and the daily cap, all failing closed. It also refuses a second open experiment on the SKU.
   - It then calls `ebay-manage-listing` `get_item` and aborts unless that call works. Only after that does it run **one** `update_item`, with the one text field plus the live quantity.
   - It logs `before_text` and `after_text` (act type `ebay_listing_text`), moves the decision `approved -> acted`, and opens a plan 07 experiment (canonicalLever `title`, days from `windowFor('title')`).
3. **Undo.** On an applied text act, press **Undo** on the bell, which sends `{ mode: "listing_undo", act_log_id }`.
   - Undo only works within 7 days and only if the act is not already undone. The SKU must still not be do-not-list, and settings and the cap must still allow it.
   - The live text, read again with `get_item`, must still equal `after_text`. If someone edited the listing since, undo refuses with `not_undoable`. Fix it by hand on eBay instead.
   - Undo PUTs the saved `before_text` back (that field plus live qty). It writes a new act row with `undo_of`, marks the original `undone`, reverts the experiment, and moves the decision `acted -> reverted`.
   - Undo never ends a listing.

Every refusal returns `{ ok:false, error, reason }` with a plain-English reason. Typical ones are `do_not_list`, `do_not_list_lookup_failed`, `do_not_list_unknown`, `settings_unavailable`, `undo_window_expired`, `already_undone`, and `not_undoable`. Read the reason, then fix the cause. Don't retry blindly.

## Who and what is eligible

- `products.ebay_do_not_list` must be exactly `false`. If it is null, the lookup errors, or the value is true, the SKU is refused. `loadEbayDoNotListProductIds` returns an empty set on error, and that empty set is **never** treated as clearance.
- A SKU in a variation group (`ebay_item_group_key` set) is refused in v1, because the group title is the one buyers see. This plan never calls `update_item_group`.
- Wording from the [DO-NOT-LIST.md](../01-foundation/DO-NOT-LIST.md) deny-list (adult coin wording, Trader Joe's) is refused.
- Backorder and hack-order SKUs stay KK-site only. There is no DB flag for them yet, so Justin names any SKU beyond the smoke SKU.
- Each SKU gets one open experiment at a time.

## Images are parked

`update_item` accepts `imageUrls`, but this plan **never sends them**. Image gaps (`lever: "image_gap"`) are a propose-only bell from `brainImageGap.ts`, with no act row and no Apply button. Generating or uploading images waits on the creative decision.

## Never

- End or delete a listing (`withdraw`, `withdraw_group`, `delete_item`, `delete_offer`, `delete_item_group`). The guard refuses these.
- Change price, ads, or Best Offer. Those belong to plan 16.
- Call `update_item` from preview, from the browser, or from a cron.
- DELETE `brain_decisions` rows.

## Kill switch (fail closed)

- `brain_settings` (id = 1) gates every preview, confirm, and undo. Acts run only when `acts_enabled` is true, `act_type_enabled` allows `ebay_listing_text`, and `daily_caps` has room. If settings are unreadable or the cap is unset, the act is refused.
- **Stop everything:** admin `{ mode: "settings_update", acts_enabled: false }`. This is logged as an approved decision first. Settings updates still run while acts are off, so the switch can be turned back on.
- **Stop just listing text:** turn off `ebay_listing_text` in `act_type_enabled` the same way.
- After real write failures, `tripKillSwitchOnStreak` may flip `acts_enabled` off by itself, and the response carries `kill_switch_tripped`. Find the cause before turning it back on. Turning it on resets `streak_reset_at`.

## Go-live (gated: needs Justin's go)

- **Phase 11:** apply `supabase/migrations/20270201_brain_act_log_text.sql` with `node scripts/supabase/brain-exec-sql.mjs --file ...` (never `supabase db push`), then the RLS audit (`RLS_AUDIT_PASSED`). Deploy `brain-safe-act` only, with `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Unauthenticated calls and forged unsigned calls must get 401.
- **Phase 12:** Justin picks one SKU and one lever, then preview, confirm, read back, undo, read back. Both act ids go in `EVIDENCE.md`. Use `payload.is_test` true. Touch no second listing.
