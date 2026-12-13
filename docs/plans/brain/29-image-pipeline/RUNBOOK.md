# Runbook: KK Brain image pipeline (plan 29)

## Summary

How to take one eBay listing from its current photos to an approved improved set, apply it, and undo it. Written 2026-12-13 (phase 15). Proof of the live path is in [EVIDENCE.md](EVIDENCE.md) (phase 13 apply/deploy, phase 14 one-SKU smoke on KK-0069).

**Links:** [README.md](README.md) · [PHASES.md](PHASES.md) · [EVIDENCE.md](EVIDENCE.md) · [IMAGE-TOOLS.md](IMAGE-TOOLS.md) · [../01-foundation/DO-NOT-LIST.md](../01-foundation/DO-NOT-LIST.md)

## Current Status

- [x] Tables `brain_image_originals`, `brain_image_jobs` and view `v_brain_image_gaps` applied (phase 13).
- [x] `brain-safe-act` (image modes) and `brain-ebay-pulse` (`image_gap_scan`) deployed; unauthenticated POST returns 401.
- [x] One-SKU apply + undo proven on KK-0069 (act `ae8dd363-a065-443b-a7af-234c430280d8`, undo `7cd59181-e707-4b00-a57b-1c6aca9337dd`).
- [x] `act_type_enabled.ebay_image_set` is **false** (default off).
- [ ] [SECURITY] `v_brain_image_gaps` is readable by non-admin authenticated users (76 rows seen in phase 13). README says admin-only. Open item for plan close.

## Scope

- Stills on single-SKU eBay listings, through `ebay-manage-listing` `update_item` (`imageUrls` + live quantity only).
- Phone approval at `pages/admin/image-approvals.html` (bell theme `image_draft`).

## Out of Scope

- Grouped (variation) listings: refused (`variation_group_not_supported`); `update_item_group` is never called.
- Title, description, price, ads, ending a listing, Amazon, TikTok, video (Higgsfield is plan 22).
- Push notifications: this plan never calls `send-push-notification`. The phone path is the bell plus the approval page.

## Flow

### 1. Find gaps (propose only)

- `brain-ebay-pulse` mode `image_gap_scan` reads `v_brain_image_gaps` (missing primary / catalog / hover / variant preview, active gallery count).
- Ranks by sell-through (`v_brain_sku_scores_heat` score, then `v_ebay_listing_workspace.sold_qty_30d`) and inserts **at most 3** `image_draft` bells per day, deduped per SKU per day, each with a `decision_id` (status `proposed`, lever `image`).
- A scan that finds nothing writes zero rows. It never returns URLs for eBay.

### 2. Stage

- Default tool is **manual upload** ($0): Justin uploads the improved file to the private `product-image-staging` bucket. Never overwrite originals in the `products` bucket.
- A `brain_image_jobs` row holds the proposed `after_urls`. Role (`lifestyle`, `scale`, `variant`, `other`) is a label a person sets; nothing is detected from pixels.
- Truth rules (`_shared/brainImageRules.ts`): never change color, count, or size; no brand logos; at most 24 URLs; a note asking to recolor/resize or naming a brand/logo is refused.

### 3. Approve on a phone

- Tap the `image_draft` bell; it opens `pages/admin/image-approvals.html`.
- Before and after stack on a narrow screen and sit side by side at 720px or wider.
- **Approve** / **Reject** call only `brain-safe-act` mode `image_decide`. Nothing goes to eBay at this step.

### 4. Preview (DB only)

- Mode `image_preview` runs `checkBrainPolicy` and the do-not-list check, then stores `before_urls` on the job. No eBay call.

### 5. Apply (one listing per confirm)

Mode `image_confirm` refuses unless all of these hold:

- [ ] `brain_settings` readable, `acts_enabled` true, `act_type_enabled.ebay_image_set` true (missing flag = off).
- [ ] `brain_settings.daily_caps.ebay_image_set` exists (currently 2) and the seatbelt gate allows it (else `gate_refused`).
- [ ] `checkBrainPolicy` passes, then `products.ebay_do_not_list === false`.
- [ ] Job and decision are `approved`; truth rules pass; no other open `image` experiment on the SKU.
- [ ] `get_item` succeeds first (a failed GET aborts; a blind PUT could wipe images and set quantity 0).
- [ ] The new set differs from the live set. An identical set is refused as `no_change` (order-sensitive), so a literal round-trip cannot be applied.

On pass: originals are copied to `brain_image_originals` first, then one `update_item` sends `imageUrls` plus the quantity from that `get_item`. The act row, decision (`acted`) and an experiment are written. Full refusal codes: README "Image act refusal codes".

### 6. Undo

- Mode `image_undo` restores the job's `before_urls` (the set `get_item` read just before the apply), the same way: `get_item`, then `update_item` with live quantity.
- No away gate and no flag gate: undo always works. It refuses only if the decision log write fails or the act is not an applied image act.
- After undo: act `undone`, job `reverted`, decision `reverted`, experiment reverted.

### 7. Keep or revert

- Experiment lever is `canonicalLever('images'|'image') = 'image'`.
- Window days come **only** from plan 07 `windowFor('image')`. Never hardcode 7 or 10. Missing `brain_experiments` returns `blocked_no_experiments`.
- Judge on `v_order_summary_plus.profit_cents`, not revenue. `keep` leaves the decision `acted`; `revert` only transitions when undo runs.

## Hard rules

- [x] Flag `ebay_image_set` is **off by default**. Turn it on only for an owner-approved act, then back off.
- [x] Originals are **append-only**: `brain_image_originals` has no UPDATE/DELETE (trigger + grants). Undo reads `brain_image_jobs.before_urls`.
- [x] Do-not-list **fails closed**: refuse unless `ebay_do_not_list === false`. A null or a lookup error refuses. The empty set `loadEbayDoNotListProductIds` returns on error is never clearance. Never auto-end a listing.
- [x] Generators stay **off** until [IMAGE-TOOLS.md](IMAGE-TOOLS.md) names a tool and a max cents, and the owner go repeats that cap. Until then spend is $0. The Super-pool generator is heavy and stays off.
- [x] Smoke rows set `payload.is_test` true; score, profit, and cover queries skip them.
- [x] Evidence records act ids and URL counts, never tokens.

## Verification Steps

- [ ] Before turning the flag on for a new SKU: read `products` for exact `ebay_do_not_list = false` and no `ebay_item_group_key`.
- [ ] After apply: live `get_item` shows the new order and unchanged quantity.
- [ ] After undo: live `get_item` matches the before read byte-for-byte; price, Best Offer, ads and promos untouched.
- [ ] Set `act_type_enabled.ebay_image_set` back to false and confirm with a read.
- [ ] When plan 39 is Done, its preflight is also required before turning the flag on.

## Risks / Concerns

- [ ] [SECURITY] Non-admin read on `v_brain_image_gaps` (see Current Status).
- [ ] [RISK] `update_item` silently uses `{}` when its own GET fails; only the `get_item`-first guard in `image_confirm` / `image_undo` protects against a wipe. Never call `update_item` for images outside these modes.

## Final Status

- [x] Runbook written and linked to [EVIDENCE.md](EVIDENCE.md) (phase 15, 2026-12-13).
