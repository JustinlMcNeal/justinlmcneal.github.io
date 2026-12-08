# KK Brain — listing acts

**Goal:** Draft one title, description, or item-specific change per SKU, show the diff, and apply it only after Justin confirms, through the existing eBay listing update path, with undo.

**Done when:** One real listing has a confirmed text change and a successful undo, both logged as an experiment and an act, with do-not-list and the kill switch honored. Image gaps are proposals only. No listing was ended. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12
**Auto-run-gated:** off

Phase 12 writes one live eBay listing. Standing go does not cover that write.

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
| Experiment | One open experiment per SKU. `ebay_title`, `ebay_description`, and `ebay_aspects` use canonicalLever `title`. Days come only from plan 07 `windowFor('title')`. |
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
- Do not edit `brainPulseSensors.ts` or `brain-ebay-pulse`. The only edit to `brainPulseUtils.ts` is adding theme `listing_draft` and its `THEME_LEVERS` entry.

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

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/14-listing-acts-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270201`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Experiment lever is canonicalLever(ebay_title|ebay_description|ebay_aspects) = title. Days come only from plan 07 `windowFor('title')`. Do not hardcode 10 or 14.
- Listing-age grace before an unsolicited rewrite: `GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))`, fallback `products.created_at`. The owner-named smoke SKU may still be rewritten.
- Theme `listing_draft` goes on `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. This plan edits `js/shared/adminNav.js`: add `BELL_THEME_PAGES.listing_draft` in that solo phase. Do not run beside plan 10.
- Preview never calls `update_item`. Confirm sends one text field and never `imageUrls`. Never call withdraw, delete_item, or delete_offer.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/listing-acts`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#14-listing-acts](../INSPIRATION.md#14-listing-acts). Sources: [../inspiration/](../inspiration/).
