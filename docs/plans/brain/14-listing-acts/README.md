# KK Brain — listing acts

**Goal:** Draft one title, description, or item-specific change per SKU, show the diff, and apply it only after Justin confirms, through the existing eBay listing update path, with undo.

**Done when:** One real listing has a confirmed text change and a successful undo, both logged as an experiment and an act, with do-not-list and the kill switch honored. Image gaps are proposals only. No listing was ended. Every earlier PHASES row is Done.

**Status:** Done (2026-12-08)

**Auto-chain:** off
**Gated phases:** 11, 12
**Auto-run-gated:** off

Phase 12 writes one live eBay listing. Standing go does not cover that write.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`RUNBOOK.md`](RUNBOOK.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · [`../07-learning-loop/`](../07-learning-loop/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../04-safe-acts/README.md`](../04-safe-acts/README.md)

## Why

Pulse can already say a listing looks weak. It cannot change the words. This plan drafts one lever, asks Justin, writes through `ebay-manage-listing`, and puts the old words back if he undoes it.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Constraints still said plans 05/07/09 artifacts might be missing; phase 1 promoted without a hard Depends gate. | Hard-stop unless 07+09 are `Done` and `brainLog` / experiments / settings exist. |
| `THEME_LEVERS` locked only on `brainPulseUtils.ts` (live map is `brainLogCore.ts`). | Wire `listing_draft` on `PulseItem` **and** `brainLogCore` `THEME_LEVERS`. |
| Shared-files / Execution-locks contradicted each other on pulse + `adminNav` / `BELL_THEME_PAGES`. | One ownership story: edit utils + log core + `adminNav` for this theme; do not edit pulse sensors / pulse function. |
| Gated PROMPTS 11–12 said “Auto runs…” and pasted Pulse/Cron CLI this plan never uses; close used `-Chain`. | Owner-go CLI for migration + `brain-safe-act` deploy/401 and listing-mode smoke; close Done without `-Chain`. |
| Do-not-list helper empty-on-error looked like clearance. | Guard must refuse on lookup error. |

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

- Depends are hard: plans **07** and **09** Status must start with `Done` (plan 05 decision log is already Done). Phase 1 stops and leaves Not started otherwise. Require live `_shared/brainLog.ts`, `brain_experiments`, and `brain_settings` — do not recreate them.
- `brain_act_log` columns are qty-shaped (`before_qty`, `after_qty`). Text before/after needs new nullable columns in a migration file. Do not stuff the title into `error`.
- Variation groups use `update_item_group` for the group title. Phase 1 says whether a single-SKU `update_item` is safe for that product. If it is not, refuse the SKU.
- Backorder SKUs stay off marketplaces. No backorder column was found. Phase 1 confirms. Do not invent the flag.
- Bell theme for these drafts is `listing_draft`, inserted by `brain-safe-act` (service role). Do not reuse `stock_sync`.
- Do not edit `brainPulseSensors.ts` or `brain-ebay-pulse`. Theme wiring only: add `listing_draft` to `PulseItem["theme"]` in `brainPulseUtils.ts` **and** `THEME_LEVERS.listing_draft` in `brainLogCore.ts` (live lever map lives there, not only in pulse utils).
- Do-not-list: fail closed unless `products.ebay_do_not_list === false`. `loadEbayDoNotListProductIds` returns an **empty set on lookup error** (fail-open) — the listing guard must not treat that empty set as “clear”; on error refuse the SKU.

## Phase 1 findings (2026-12-08)

Read-only. No eBay call, no edit to `ebay-manage-listing`, no deploy, no SQL write.

- **Depends:** plan 07 `Done (2026-12-07)`, plan 09 `Done (2026-12-07)`. `_shared/brainLog.ts` and `_shared/brainLogCore.ts` exist. `brain_experiments` and `brain_settings` are live (`information_schema` read). Indexes already show **Active** on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. Auto-chain on, Auto-run-gated off.
- **`update_item` (ebay-manage-listing ~L847):** there is no `preview` flag. It GETs `/inventory_item/{sku}` and then **PUTs** the full inventory item (create-or-replace), a live write. It merges `title` / `description` / `aspects` / `imageUrls` over the existing product. `imageUrls` is kept from eBay when it is not sent, and `aspects` goes through `normalizeProductAspects`, which may add default required aspects. **Caution:** if that internal GET fails, `existingItem` is `{}` and the PUT goes out anyway. Title and description fall back to the request or `""`, `imageUrls` to `[]`, and quantity to `product.quantity` or **0**. Phase 7 confirm must run its own `get_item` first, abort unless it succeeds, and send the one changed field plus the current quantity from that GET. It also sets `products.ebay_sku` for `code = sku`.
- **`get_item` (~L823):** read-only GET. On failure it returns `success:false` and a `transient` flag (no throw). This is the before-text source.
- **`update_item_group` (~L2384):** PUTs the whole `inventory_item_group` with `title || ""`, `description || ""`, `imageUrls || []`, `variantSKUs`, and `variesBy || {}`. A partial body **wipes** the group's images and description. **Variation caution:** on a group listing the buyer-facing title and description come from the group, not the variant inventory item, so single-SKU `update_item` does not change them. v1 refuses any SKU whose product has `ebay_item_group_key` set (or whose variants are grouped). Do not call `update_item_group` in this plan.
- **`withdraw` (~L1499) / `withdraw_group` (~L1531) / `delete_item` (~L804) / `delete_offer` (~L1566) / `delete_item_group` (~L2431):** these end or delete listings. `delete_item` also nulls `products.ebay_*`. The guard refuses all of them (plus `withdraw_group`).
- **`brain_act_log` (live):** `id, notification_id, act_type, product_id, variant_id, sku, before_qty, after_qty, sync_run_id, status, undo_of, error, created_at, created_by, decision_id`. Qty-shaped only. Status check: `previewed|applied|failed|undone`. Text columns need the phase 3 migration.
- **Do-not-list helper:** `_shared/ebayDoNotList.ts` `loadEbayDoNotListProductIds` returns an **empty Set on lookup error** (warn only), and `isEbayDoNotListProductCode` returns **false** on error. Both fail open. The listing guard must read `products.ebay_do_not_list` itself and proceed only when it is exactly `false`. On error or null, refuse.
- **Text / aspects / image fields (no invented columns):**
  - `products`: `name` (site name, not the eBay title), `code`, `ebay_sku`, `ebay_listing_id`, `ebay_offer_id`, `ebay_item_group_key`, `ebay_status`, `ebay_category_id`, `ebay_do_not_list`, `catalog_image_url`, `catalog_hover_url`, `primary_image_url`, `created_at`. There is **no** description, eBay title, or aspects column.
  - `product_variants`: `title`, `sku`, `option_name`, `option_value`, `option_values`, `preview_image_url`.
  - `product_gallery_images`: `product_id`, `variant_id`, `url`, `position`, `is_active` (image-gap source). `v_ebay_listing_workspace.gallery_image_count` also exists.
  - `ebay_listing_inventory_cache`: `ebay_sku`, `ebay_item_id`, `listing_status`, qty fields, `created_at`. `raw_payload_json` keys are only `offerId`, `offerQuantity`, `inventoryQuantity` (73 rows), so there is **no title or description in cache**.
  - `ebay_category_cache.aspects` holds category aspect definitions, not listing values.
  - So the live eBay title, description, and aspects are only on eBay. Draft `before` is null until confirm runs `get_item`, and the template drafts from `products.name` and variant options.
- **Backorder / hack-order:** no `backorder` or `hack` column in `public` (`information_schema` scan). No flag is invented. Treat this as an open item for Justin before any SKU is eligible beyond the owner-named smoke SKU.
- **Functions:** `supabase/config.toml` has **18** `[functions.*]` blocks. `[functions.brain-safe-act]` is present with `verify_jwt = false`. No new function is needed.
- **Migration prefix:** no file in `supabase/migrations/` starts with `20270201`. It is referenced only in this plan's docs, so it is free.

## Phase 2 decision — function cap (2026-12-08)

- **Extend `brain-safe-act`; add no new edge function.** `supabase/config.toml` has **18** `[functions.*]` blocks (re-counted 2026-12-08) and the project hit the function cap (402) on 2026-12-05. Listing modes (`listing_preview`, `listing_confirm`, `listing_undo`) go inside `brain-safe-act` (phases 7–8).
- **`verify_jwt = false` stays** on `[functions.brain-safe-act]`. In-code auth (service_role / x-cron-secret / admin JWT, plan 11) remains the only guard. No `config.toml` edit in this plan.
- **Usage class (USAGE.md):** the act path (guard, template draft, preview, confirm, undo) is **light** — deterministic rules, DB reads, one `ebay-manage-listing` call on confirm/undo. Model-written copy would be **heavy**; it is **not built in this plan** (drafts are templates Justin edits), and it gets no cron.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Which image tool for "vendor baseline to improved"? | Defer images until the creative decision. Propose the gap only. |
| May title drafts call a model? | No. Template draft plus Justin's edit. Model copy is heavy and stays off. |

## Shared files

Touches `supabase/functions/brain-safe-act/index.ts` (phases 7–8, solo), `js/shared/adminNav.js` (phase 9 — `BELL_THEME_PAGES.listing_draft` + Confirm/Undo for that theme only), `brainPulseUtils.ts` (`PulseItem` theme union), and `brainLogCore.ts` (`THEME_LEVERS`). Calls `ebay-manage-listing` and does not edit it. Does not edit `ebay-manage-ads`, `brainPulseSensors.ts`, `brain-ebay-pulse`, or `pages/admin/brain.html`. Do not run this beside plan 15 or plan 16 (same act function / bell file), or beside plan 10 while `adminNav.js` is Active.

## Parallel chats

```text
OK:   after phase 2, phases 3, 4, and 5 together (migration, guard file, draft file)
NOT:  phases 7-9 with anything; this plan beside 15 or 16
```

Safe beside plan 13 (parcel), which does not touch these files.

## Execution locks

- Promote sets Status Active and **Auto-chain:** off. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/14-listing-acts-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- Theme `listing_draft`: add to `PulseItem["theme"]` in `brainPulseUtils.ts` and `THEME_LEVERS.listing_draft` (lever name from Plan 07 — typically `title` / listing text) in `brainLogCore.ts`. Phase 9 adds `BELL_THEME_PAGES.listing_draft` in `adminNav.js` (this plan owns that key for Confirm/Undo; do not run beside plan 10).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing. Never treat `loadEbayDoNotListProductIds` empty-on-error as clearance.
- Solo locks for this plan: `brain-safe-act`, `js/shared/adminNav.js`, `brainPulseUtils.ts`, `brainLogCore.ts`. Do not edit those beside another Active plan that touches them. Do **not** edit `brain-ebay-pulse` or `brainPulseSensors.ts` in this plan.
- A preview that finds nothing writes zero rows (or a clear refuse reason) — never a silent marketplace call.
- Reserved migration prefix `20270201`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Experiment lever is canonicalLever(ebay_title|ebay_description|ebay_aspects) = title. Days come only from plan 07 `windowFor('title')`. Do not hardcode 10 or 14.
- Listing-age grace before an unsolicited rewrite: `GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))`, fallback `products.created_at`. The owner-named smoke SKU may still be rewritten.
- Preview never calls `update_item`. Confirm sends one text field and never `imageUrls`. Never call withdraw, delete_item, or delete_offer.

## How to execute

1. Wait until plans **07** and **09** are `Done`. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 14-listing-acts"`. Smojo verifies 07+09 are `Done` and no conflicting `brain-safe-act` / `adminNav.js` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/listing-acts phase N` (one phase per chat; parallel prep chats update `PHASES.md` via `mark-phase.ps1`).
4. **Auto-run-gated:** off. Smojo stops at gated phases 11–12 for Justin's go in that chat (standing go does not cover a live listing write). After go, run the local CLI in the PROMPTS block — never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#14-listing-acts](../INSPIRATION.md#14-listing-acts). Sources: [../inspiration/](../inspiration/).
