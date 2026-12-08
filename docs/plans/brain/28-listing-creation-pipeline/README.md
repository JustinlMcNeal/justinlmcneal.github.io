# KK Brain — listing creation pipeline

**Goal:** From an admin product, build channel drafts (eBay now, the KK site always, Amazon and TikTok only as later packs), require a SKU and a landed cost, run the policy guard, and create on eBay only after Justin approves on his phone.

**Done when:** A coverage view answers "listed everywhere?" per SKU; a draft refuses when landed cost or the plan 16 floor module is missing, or when do-not-list or backorder blocks eBay; one gated smoke creates an eBay draft via `create_item` and `create_offer` and then removes it with `discard_draft` or `delete_item`; a second gated smoke publishes one owner-picked SKU; the decision log has both acts; no new edge function was added.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13, 14
**Auto-run-gated:** off

Phases 13-14 create and publish a live listing. Standing go does not cover that write.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · create path [`../../../supabase/functions/ebay-manage-listing/index.ts`](../../../supabase/functions/ebay-manage-listing/index.ts) · relist [`../../../supabase/functions/relist-ebay-from-product/index.ts`](../../../supabase/functions/_shared/ebayRelistFromProduct.ts) · publish helper [`../../../supabase/functions/_shared/ebayListingPublishUtils.ts`](../../../supabase/functions/_shared/ebayListingPublishUtils.ts) · floors [`../16-pricing-ads-acts/`](../16-pricing-ads-acts/) · guard [`../27-policy-guard/`](../27-policy-guard/)

## Why

CHANNELS.md says every sellable SKU goes to the KK site, eBay, and Amazon when Amazon is live. Today create is a hand path through `ebay-manage-listing` (`create_item`, `create_offer`, `publish`) and ended listings go through `relist-ebay-from-product`. Policy, floor price, bundle variants, and a coverage report are not one checklist. This plan drafts, asks, then uses those existing tools.

## Not this plan

- Rewriting a live title (plan 14) or generating photos (plan 29).
- A new edge function, or edits to `ebay-manage-listing` / `ebay-manage-ads`.
- Amazon or TikTok API calls. Packs are documents until those pods are open.
- Publishing a do-not-list SKU, a site-only backorder SKU, or a SKU with no landed cost.
- Auto-publish. Confirm each step. End-listing stays human. Undo after publish is a human `withdraw`, not an automatic end.
- Etsy. That account is banned.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 14, 15, and 27 Done before phase 1 promotes. Plan 16's `_shared/brainPriceFloor.ts` is required for a priced draft. If that file is missing, the builder refuses a price. It does not invent 13.25% + $0.40 in a second copy. |
| Modes | On `brain-safe-act`: `listing_create_preview`, `listing_create_confirm`, `listing_create_undo`, `listing_create_publish`. Admin JWT. Kill switch, caps, and the policy guard fail closed. |
| Create | Confirm calls `create_item` then `create_offer` and stops. Publish is its own confirm. Preview does not call eBay. |
| Undo | Before publish, `discard_draft` or `delete_item` (phase 1 picks the one that removes a draft). After publish, no automatic withdraw. |
| Relist | Use `relist-ebay-from-product` only when the coverage row says the listing ended and the relist helper's own action is `ready_to_relist`. Never for `ebay_do_not_list` or site-only backorder. |
| Intake | SKU (`products.code`) and landed cost (`product_variants.unit_cost_override_cents` or `products.unit_cost`) required. Images in order: primary, catalog, then active `product_gallery_images`. No generated images. |
| Site | A product that is sellable on the site counts as listed on the site. No extra site API. Adult coins in DO-NOT-LIST.md may stay on the site and must not get an eBay draft. |
| Bundles | If plan 15 left a candidate helper or `inventory_bundle_rules`, attach variant qty. If not, draft the single SKU and say bundles were skipped. |
| Shipping | Confirm lets `ebay-manage-listing` use its existing policy env fallback. Preview does not read or print those env values. |
| Coverage | View `v_brain_listing_coverage`: site, eBay `ebay_status`, Amazon only if phase 1 names a real column, TikTok false until plan 23. security_invoker, no anon grant. |
| Phone | Preview bell shows before/after and one Confirm. The products panel stacks at 360px. Large buttons. |
| Usage | Draft build is light. Publish is a gated act, not a cron. |
| Log | Every preview, confirm, undo, and publish writes a decision (`lever` `listing_create`) and honors plan 09 caps. New act type ships off in `brain_settings` until phase 13's smoke passes, then phase 14 may use it for the one publish. |

## Constraints

- Workers never call eBay, apply, deploy, or print policy ids.
- `pages/admin/products.html` and any new admin JS go live on push. The mount phase does not push. The gated phase does not push `pages/admin/products.html` unless the owner says that page ships in that chat.
- Do not edit `brainPulseSensors.ts`, `brain-ebay-pulse`, `js/shared/adminNav.js`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run beside another plan that is editing `brain-safe-act`.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Does the first smoke publish? | No. Phase 13 creates a draft and removes it. Phase 14 publishes one SKU you pick. |
| Floor module not in the tree yet? | Refuse the priced draft. Do not copy plan 16's formula. |
| Amazon and TikTok in this plan? | No. PACKS.md only. No API calls. |
| Do-not-list coins on the site? | Yes, site coverage may be true. eBay create is refused. |

## Shared files

Edits `supabase/functions/brain-safe-act/index.ts` and `pages/admin/products.html`. Adds `_shared/brainListingDraft.ts` and `js/admin/products/listingDraft.js`. Calls `ebay-manage-listing` and, when the row is an ended listing, `relist-ebay-from-product`. Does not edit those functions, `js/shared/adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 2, 3, and 4 (all P, different files) after phase 1
NOT:  solo beside anything; this plan beside any other editor of brain-safe-act
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/28-listing-creation-pipeline-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270215`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Fail closed unless `ebay_do_not_list === false` for the eBay channel. Listing-age grace matches plan 06: `GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))`, fallback `products.created_at`.
- Price only by calling `brainPriceFloor.ts`. Missing file returns `price_refused`. Do not copy a fee percent into this plan.
- Confirm calls create and does not publish. Publish is its own mode and refuses while the act flag is off. Undo before publish uses the draft-removing action phase 1 names. Never `withdraw` to undo a published listing.
- Theme `listing_create` goes on `PulseItem["theme"]` and `THEME_LEVERS`. Bundle variants only from `rule_type = 'virtual_bundle'`. Reserved migration prefix `20270213`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/listing-creation-pipeline`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## ENDGAME notes

Depends in the map are 14, 15, and 27. Price still needs plan 16's module; this plan refuses rather than inventing a floor, and it does not add 16 as a hard Depends. The map's gate is marketplace writes. This README also gates the view apply and the `brain-safe-act` deploy. Plan 24 is not the final close. ENDGAME's phase-count paragraph still stops at plan 24.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#28-listing-creation-pipeline`](../INSPIRATION.md#28-listing-creation-pipeline). Sources: [`../inspiration/`](../inspiration/).
