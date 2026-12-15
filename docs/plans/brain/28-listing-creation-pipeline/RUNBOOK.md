# Runbook: listing creation pipeline (plan 28)

## Summary

How to put a KK product on eBay from your phone with the Brain listing panel: preview, confirm (draft), undo, and publish. Also covers the coverage report, why a draft gets refused, and the rules that stay human. Everything runs through `brain-safe-act` (admin login). The browser never calls eBay.

Links: [README.md](README.md) · [EVIDENCE.md](EVIDENCE.md) (live smoke ids) · [INTAKE.md](INTAKE.md) (intake checklist) · [PACKS.md](PACKS.md) (Amazon and TikTok later) · [../01-foundation/DO-NOT-LIST.md](../01-foundation/DO-NOT-LIST.md)

## Current Status

- [x] [DONE] Preview, confirm, undo, and publish modes live on `brain-safe-act` (phases 7-9, deployed phase 12).
- [x] [DONE] Draft smoke and undo passed on KK-0031 (phase 13, see EVIDENCE.md).
- [x] [DONE] Publish smoke passed: KK-0031 (single SKU) and KK-0014 (color variations) live (phase 14, see EVIDENCE.md).
- [x] [DONE] `act_type_enabled.listing_create` ends **false** and `daily_caps.listing_create` ends at 1.

## Scope

- Phone steps for `listing_create_preview`, `listing_create_confirm`, `listing_create_undo`, `listing_create_publish`.
- Coverage report (`v_brain_listing_coverage`).
- Refusal reasons and what to do about each.

## Out of Scope

- Ending, withdrawing, or deleting a live listing (human only, on eBay).
- Amazon and TikTok (pack only, see PACKS.md). Etsy is banned.
- Editing a live title or price (other plans).

## Before you start

- [ ] Product is saved in Admin > Products and has a SKU (`products.code`).
- [ ] Landed cost is set (variant `unit_cost_override_cents`, else `products.unit_cost`).
- [ ] `ebay_do_not_list` is exactly false and the SKU is not site-only backorder.
- [ ] Away mode is **off** (confirm and publish set a price, so away mode refuses them).
- [ ] Turn the act on for this run only: `settings_update` sets `act_type_enabled.listing_create` true and `daily_caps.listing_create` to the number of acts you need. Confirm and publish **each** count, so one SKU confirm + publish on the same Eastern day needs cap 2. Preview and undo do not count.

## Phone steps

Open Admin > Products, tap the product. The **Listing draft** panel sits in the product modal (after AI fill). It shows a coverage line and four big buttons, stacked.

### 1. Preview (no eBay call)

- [ ] Tap **Preview**. It runs policy, do-not-list, backorder, landed cost, and `evaluatePriceFloor`.
- [ ] Check Before / After (price, profit, landed, image count).
- [ ] It writes one decision (`proposed`, lever `relaunch`) and one bell. Works even while the act flag is off.
- Note: one preview bell per product/variant per Eastern day (dedupe). A bell that was already confirmed cannot be confirmed again that day.
- Color variations (one eBay listing, many colors): preview with `group: true` (API body, not a panel button yet). Needs at least 2 variants with stock; qty-0 variants are left out.

### 2. Confirm (creates an unpublished eBay draft)

- [ ] Tap **Confirm**. It re-checks everything, then calls `create_item` and `create_offer` (or `create_item_group` + `create_group_offer` for a group). It does **not** publish.
- [ ] Panel says "Draft created (offer …). Not published." DB `ebay_status` becomes `draft`.

### 3. Undo (before publish only)

- [ ] Tap **Undo**. It calls `discard_draft` only. Needs the kill switch on, not the act flag, so a draft can always be removed.
- [ ] `discard_draft` refuses an active listing. After publish, undo is not available here.

### 4. Publish (goes live)

- [ ] Tap **Publish**. Needs the act flag exactly true, away mode off, and a free cap slot. It re-checks the guards, sets the description and item specifics (`update_item`), then `publish` (or `publish_group`).
- [ ] Panel says "Live on eBay (listing …)". Record the listing id and decision id in EVIDENCE.md if it is a smoke.

### 5. Close out

- [ ] `settings_update`: `act_type_enabled.listing_create` **false**, `daily_caps.listing_create` back to 1.
- [ ] Read back both values.

## After publish: withdraw is human

- [ ] To take a listing down, end it yourself on eBay (Seller Hub). Brain never calls `withdraw`, `delete_item`, or auto-ends a listing.

## Coverage report

View `v_brain_listing_coverage` (admin login; no anon access). One row per product:

| Column | Meaning |
|---|---|
| `site_listed` | Sellable on karrykraze.com counts as listed |
| `ebay_status` | `not_listed` / `draft` / `active` / ended |
| `ebay_blocked` | True unless `ebay_do_not_list` is exactly false |
| `ebay_missing`, `coverage_rank` | Site best-sellers missing from eBay rank first (`sold_30d` + plan 06 score) |
| `amazon_listed`, `tiktok_listed` | Always false in this plan (PACKS.md) |

Read-only query from the PC: `node scripts/supabase/brain-exec-sql.mjs` with a SELECT on the view ordered by `coverage_rank`.

## Refusals

Every refusal writes a decision and makes zero eBay calls.

| Code | Why | Fix |
|---|---|---|
| `missing_landed_cost` | No variant override and no `unit_cost` | Add the landed cost, preview again |
| `floor_refused` | `evaluatePriceFloor` says the price loses money | Raise the price or skip the SKU. No fee math copied here |
| `do_not_list` / `do_not_list_unknown` / `do_not_list_lookup_failed` | Flag true, null, or unreadable | Site only. Never list KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033 |
| `backorder_blocked` | `site_only_backorder` true or guard unreadable | Site only. Backorder / hack-order SKUs never go to eBay |
| `policy_blocked` / `policy_unreadable` | Policy guard (plan 27) blocked or could not read | Fix the wording/flag it names |
| `act_type_disabled` | `listing_create` flag is not true | Turn it on for the run (confirm and publish only) |
| `daily_cap_reached` | Cap used (confirm and publish both count) | Raise the cap for the run or wait for the next Eastern day |
| `away_gate_refused` (`away_mode_price_refused` / `away_mode_unreadable`) | Away mode on or unreadable | Turn away mode off |
| `bell_not_listing_create` | Today's preview bell was already used | Next Eastern day, or an owner-approved reopen (see EVIDENCE.md phase 14) |
| `variant_required` | Product has several active variants | Pick a variant, or preview with `group: true` |
| `category_missing` | No eBay category id | Pass the category id on confirm |

## Verification Steps

- [x] Draft and undo proved live on KK-0031 (EVIDENCE.md phase 13).
- [x] Single-SKU and group publish proved live (EVIDENCE.md phase 14).
- [x] Flag ends false and cap ends 1 (EVIDENCE.md).

## Final Status

- [x] [DOCS] Runbook written (plan 28 phase 15, 2026-12-13).
