# KK Brain — listing acts

**Goal:** Draft one title, description, or item-specific change per SKU, show the diff, and apply it only after Justin confirms, through the existing eBay listing update path, with undo.

**Done when:** One real listing has a confirmed text change and a successful undo, both logged as an experiment and an act, with do-not-list and the kill switch honored. Image gaps are proposals only. No listing was ended. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12

Gated = owner go, run by Auto. Phases 1-10 write docs, SQL, and code only. Phase 11 applies and deploys. Phase 12 is one live listing, then undo.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · [`../07-learning-loop/`](../07-learning-loop/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../04-safe-acts/README.md`](../04-safe-acts/README.md)

## Why

Pulse can already say a listing looks weak. It cannot change the words. This plan drafts one lever, asks Justin, writes through `ebay-manage-listing`, and puts the old words back if he undoes it.

## Not this plan

- Price, ads, Best Offer, or ending a listing (`withdraw`, `delete_item`, `delete_offer`). Those are plans 16 and never-auto.
- Generating or uploading images. Heavy, and parked until the creative decision.
- A new edge function. Extend `brain-safe-act`.
- Rewriting `ebay-manage-listing`. Call it.
- The Brain page (`pages/admin/brain.html`). Plan 10 owns that file. Confirm on the existing admin bell.
- More than one lever on the same SKU while an experiment is open (plan 07).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 07 and 09 Done. Decision log from plan 05. |
| Path | `ebay-manage-listing` action `update_item` writes title, description, and aspects. There is no `preview` flag. The handler GETs the inventory item and then PUTs. That PUT is a live write. |
| Preview | Brain preview is database-only. It must not call `update_item`. Live `get_item` runs only inside the gated confirm, to capture the true before-text. |
| One lever | One of `ebay_title`, `ebay_description`, or `ebay_aspects` per SKU. Not all three. |
| Images | `update_item` accepts `imageUrls`, but this plan never sends them. Image gaps are a bell proposal with no Apply button. |
| Do-not-list | Read `products.ebay_do_not_list` directly. `loadEbayDoNotListProductIds` returns an empty set on error (plan 04). Fail closed. |
| Policy | A local deny-list drawn from `DO-NOT-LIST.md` (adult coin wording, Trader Joe's). No page scrape. |
| Experiment | One open experiment per SKU, window 10-14 days for title / description / specifics (plan 07). |
| Seatbelts | Read `brain_settings` from plan 09. If `acts_enabled` is not true, or this act type is disabled, or the cap is unreadable, refuse. Do not keep `DAILY_CAP = 10` as the source of truth. |
| Undo | Confirm stores the previous text. Undo calls `update_item` with that text only, and only if the live text still equals the applied text. |
| Audit | Decision row on propose and on act. Act row in `brain_act_log`. |
| Cache | `ebay_listing_inventory_cache` has qty and `raw_payload_json`, not a title column. Do not invent `ebay_title`. |
| Function cap | 402 on 2026-12-05. Do not add a function. `brain-safe-act` is already in `config.toml` with `verify_jwt = false`. |
| Usage | Drafting copy with a model is **heavy** and is not a cron. This plan's drafts are templates Justin edits. No new schedule. |

## Constraints

- `brain_experiments`, `brain_settings`, and `_shared/brainLog.ts` were not in the tree on 2026-12-05. They belong to plans 07, 09, and 05. Phase 1 re-checks. If a later phase cannot see the real file, it stops Blocked. It does not create those objects.
- `brain_act_log` columns are qty-shaped (`before_qty`, `after_qty`). Text before/after needs new nullable columns in a migration file. Do not stuff the title into `error`.
- Variation groups use `update_item_group` for the group title. Phase 1 says whether a single-SKU `update_item` is safe for that product. If it is not, refuse the SKU.
- Backorder SKUs stay off marketplaces. No backorder column was found. Phase 1 confirms. Do not invent the flag.
- Bell theme for these drafts is `listing_draft`, inserted by `brain-safe-act` (service role). Do not reuse `stock_sync`.
- Do not edit `brainPulseSensors.ts`, `brainPulseUtils.ts`, or `brain-ebay-pulse`. Plan 13 owns those during its run.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Which image tool for "vendor baseline to improved"? | Defer images until the creative decision. Propose the gap only. |
| May title drafts call a model? | No. Template draft plus Justin's edit. Model copy is heavy and stays off. |

## Shared files

Touches `supabase/functions/brain-safe-act/index.ts` (phases 7 and 8, solo) and `js/shared/adminNav.js` (phase 9, solo). Calls `ebay-manage-listing` and does not edit it. Does not edit `ebay-manage-ads`, the pulse files, or `pages/admin/brain.html`. Do not run this beside plan 15 or plan 16; they edit the same act function and the same bell file.

## Parallel chats

```text
OK:   after phase 2, phases 3, 4, and 5 together (migration, guard file, draft file)
NOT:  phases 7-9 with anything; this plan beside 15 or 16
```

Safe beside plan 13 (parcel), which does not touch these files.

## How to execute

1. `Do KK brain/listing-acts phase N`. One phase per chat.
2. Workers never call eBay. Confirm's live GET/PUT exists in code and runs only in phase 12.
3. Phases 11 and 12 wait for Justin. He picks the one listing for the smoke.
4. Close sets Status Done on this README, both plan indexes, and the roadmap.
