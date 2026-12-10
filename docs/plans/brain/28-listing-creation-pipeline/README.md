# KK Brain — listing creation pipeline

**Goal:** From an admin product, build channel drafts (eBay now, the KK site always, Amazon and TikTok only as later packs), require a SKU and a landed cost, run the policy guard and the site backorder guard, and create on eBay only after Justin approves on his phone.

**Done when:** A coverage view answers "listed everywhere?" per SKU; a draft refuses when landed cost is missing, when `evaluatePriceFloor` refuses, or when do-not-list or `site_only_backorder` blocks eBay; theme `listing_create` is on `PulseItem` and `THEME_LEVERS`; one gated smoke creates an eBay draft via `create_item` and `create_offer` and then removes it with `discard_draft`; a second gated smoke publishes one owner-picked SKU and then sets the act flag false; the decision log has both acts; no new edge function was added.

**Status:** Not started

**Auto-chain:** off

**Gated phases:** 12, 13, 14

**Auto-run-gated:** off

Phase 12 applies SQL and deploys `brain-safe-act`. Phases 13 and 14 create and publish a live eBay listing. Standing go does not cover those marketplace writes. Smojo stops at 12, 13, and 14 for owner go in that chat. This plan does not push to main.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · create path [`../../../supabase/functions/ebay-manage-listing/index.ts`](../../../supabase/functions/ebay-manage-listing/index.ts) · relist [`../../../supabase/functions/_shared/ebayRelistFromProduct.ts`](../../../supabase/functions/_shared/ebayRelistFromProduct.ts) · publish helper [`../../../supabase/functions/_shared/ebayListingPublishUtils.ts`](../../../supabase/functions/_shared/ebayListingPublishUtils.ts) · floors [`../16-pricing-ads-acts/`](../16-pricing-ads-acts/) · guard [`../27-policy-guard/`](../27-policy-guard/) · backorder [`../17-site-pod/`](../17-site-pod/)

## Why

CHANNELS.md says every sellable SKU goes to the KK site, eBay, and Amazon when Amazon is live. Today create is a hand path through `ebay-manage-listing` (`create_item`, `create_offer`, `publish`) and ended listings go through `relist-ebay-from-product` (`relist_action` `ready_to_relist`). Policy, floor price, bundle variants, and a coverage report are not one checklist. This plan drafts, asks, then uses those existing tools. `discard_draft` is the undo: it refuses `ebay_status = active`.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| Floor, bundles, Amazon column, and undo were "if the file / column / action is present." | Hard-stop unless plans **14**, **15**, **16**, **17**, and **27** Status start with `Done` and `brainPolicy.ts`, `brainPriceFloor.ts` (`evaluatePriceFloor`), and `siteBackorderGuard.ts` exist. Undo is `discard_draft`. `amazon_listed` is false. Bundles come only from `rule_type = 'virtual_bundle'`. |
| Theme `listing_create` was aimed at `THEME_LEVERS` in the wrong file, and the lever token was `listing_create` (`canonicalLever` returns null). | Add `listing_create` to `PulseItem["theme"]` and `THEME_LEVERS.listing_create = "relaunch"` in `brainLogCore.ts`. Decisions stamp lever `relaunch`. This plan does not open an experiment and does not call `windowFor`. |
| Shared files and Execution locks disagreed (locks solo-locked pulse, sensors, `amazonAuthUtils.ts`, and `adminNav.js`). | Solo locks are `brain-safe-act/index.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, and `pages/admin/products.html`. |
| Gated prompts said "Auto runs…" and pasted Pulse and Cron CLI this plan does not use. Close used `-Chain`. Phase 12 could push `products.html`. | **Auto-run-gated:** off. Phase 12 applies `20270215`, deploys `brain-safe-act`, and runs `--unauth-check`. It does not push. Phases 13 and 14 are phone confirms (admin JWT). `invoke-brain-pulse.mjs` is not used on `brain-safe-act`. Close marks Done without `-Chain`. |
| Do-not-list could pass through the helper that returns false on error. | Refuse unless `ebay_do_not_list === false`. A guard read error refuses. Do not call `loadEbayDoNotListProductIds` or `isEbayDoNotListProductCode`. |
| Smojo slug was `complete plan brain/listing-creation-pipeline`. | `"complete plan 28-listing-creation-pipeline"`. |
| Prefix `20270215` was only a reservation. | Claimed. Checked 2026-12-09: no `supabase/migrations/20270215*` file. Neighbors: plan 27 `20270214`, plan 29 `20270216`. |

## Audit 2026-12-10

Checked against the repo, plans 14, 25, 38, and 39, and the DO-NOT-LIST, ORG, USAGE, and CHANNELS locks.

| Change | Why |
|---|---|
| Away mode | Decided: create confirm and publish are away-gated through `AWAY_PRICE_ACTS` (they set a price). Preview and discard stay open. |
| Backorder action named | Guard exists (`siteBackorderGuard.ts`, action `relist`); no when-present branch. |
| Order | Runs last of 27, 29, 30, 28 (shared `brain-safe-act`, `brainPulseUtils.ts`, `brainLogCore.ts`; Parallel check 2026-12-10). |
| Profit | Coverage ranks missing-from-eBay SKUs by site sell-through and score, best sellers first. |
| Plan 39 | Preflight required for `listing_create` once 39 is Done. |
| Checked, unchanged | Prefix `20270215` free; `evaluatePriceFloor` and `siteBackorderGuard.ts` exist; 14, 15, 16, 17 Done; 27 pending; live create and publish stay gated (phases 13, 14). |

## Not this plan

- Rewriting a live title (plan 14) or generating photos (plan 29).
- A new edge function, or edits to `ebay-manage-listing` / `ebay-manage-ads`.
- Amazon or TikTok API calls. Packs are documents until those pods are open. `amazon_listed` stays false.
- Publishing a do-not-list SKU, a site-only backorder SKU, or a SKU with no landed cost.
- Auto-publish. Confirm each step. End-listing stays human. Undo after publish is a human `withdraw`, not an automatic end. This plan never calls `withdraw`.
- Copying the 13.25% or $0.40 fee into this plan. `evaluatePriceFloor` is the only price check.
- Etsy. That account is banned.
- Pushing `pages/admin/products.html` to main.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **14**, **15**, **16**, **17**, and **27** Status start with `Done`. `_shared/brainPolicy.ts`, `_shared/brainPriceFloor.ts` (`evaluatePriceFloor`), and `_shared/siteBackorderGuard.ts` exist. Phase 1 stops otherwise. ENDGAME names 14, 15, and 27. 16 and 17 are required because a priced draft cannot invent a floor and cannot invent the backorder flag. | `brainPolicy.ts` exports `checkBrainPolicy` (plan 27). Order is 27, 29, 30, then this plan (shared `brain-safe-act`).
| Modes | On `brain-safe-act`: `listing_create_preview`, `listing_create_confirm`, `listing_create_undo`, `listing_create_publish`. Admin JWT. No cron secret. Kill switch, caps, policy, and backorder fail closed. |
| Create | Confirm calls `create_item` then `create_offer` and stops. Publish is its own confirm. Preview does not call eBay. |
| Undo | Before publish, `discard_draft`. It refuses an active listing. After publish, no automatic `withdraw` and no `delete_item`. |
| Relist | Use `relist-ebay-from-product` only when the coverage row says the listing ended and `relist_action` is `ready_to_relist`. Never for `ebay_do_not_list` or `site_only_backorder`. |
| Intake | SKU (`products.code`) and landed cost (`product_variants.unit_cost_override_cents`, else `products.unit_cost`) required. Images in order: primary, catalog, then active `product_gallery_images`. No generated images. |
| Price | Call `evaluatePriceFloor`. A `refused` result blocks the priced draft. Do not copy `EBAY_FVF_RATE` or `EBAY_FIXED_FEE_USD` into this plan. |
| Site | A product that is sellable on the site counts as listed on the site. No extra site API. Adult coins in DO-NOT-LIST.md (KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033) may stay on the site and must not get an eBay draft. |
| Backorder | `brain-safe-act` calls `siteBackorderGuard`. A true flag or a read error refuses the eBay draft. The pure draft module takes that boolean. It does not import the guard (the guard may import Deno). Do not invent a second flag name. |
| Bundles | Attach variant qty only from `inventory_bundle_rules` where `rule_type = 'virtual_bundle'`. Zero matching rows means the single SKU. Do not edit `virtualBundleChannelQty.ts`. |
| Shipping | Confirm lets `ebay-manage-listing` use its existing policy env fallback. Preview does not read or print those env values. |
| Coverage | View `v_brain_listing_coverage`: `site_listed`, `ebay_status`, `ebay_blocked` (true unless `ebay_do_not_list` is exactly false), `amazon_listed` false, `tiktok_listed` false. security_invoker, no anon grant. Do-not-list rows stay in the view so the report can show them blocked. |
| Theme | `listing_create` on `PulseItem["theme"]` and `THEME_LEVERS.listing_create = "relaunch"` in `brainLogCore.ts`. Decision lever is `relaunch` (`canonicalLever("relaunch")`). `canonicalLever("listing_create")` is null, so the code does not pass the theme name as the lever. No `brain_experiments` row. Do not call `windowFor`. Do not hardcode 14. |
| Phone | Preview bell shows before/after and one Confirm. The products panel stacks at 360px. Large buttons. |
| Usage | Draft build is light. Publish is a gated act, not a cron. |
| Log | Every preview, confirm, undo, and publish writes a decision (lever `relaunch`, `usage_class` `light`) and honors plan 09 caps. `act_type_enabled.listing_create` stays false until phase 13. Phase 14 sets it false again after the one publish. |
| Age | This view has no listing-age column. Do not invent a grace day count. Plan 06 owns `GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))`. |
| Away mode | `listing_create_confirm` and `listing_create_publish` set a live price, so they respect away mode: add both to `AWAY_PRICE_ACTS` in `brainGovernorCore.ts` (that constant only). Away on refuses with `away_mode_price_refused`; unreadable refuses with `away_mode_unreadable`. Preview and `listing_create_undo` (`discard_draft`) stay allowed. |
| Backorder call | `checkSiteBackorderGuard` with action `relist` (its marketplace-create refusal) for a new eBay draft. `flagged` and `unreadable` refuse. |
| Priority | Coverage rows rank by site sell-through (30-day units) and plan 06 overall score, so site best-sellers missing from eBay come first (phase 1 names the columns). Profit means `v_order_summary_plus.profit_cents` (plan 25). |
| Plan 39 | When plan 39 is Done, turning `listing_create` on also needs its preflight. Until then the phase 13 draft smoke is the proof. |

## Constraints

- Workers never call eBay, apply, deploy, or print policy ids.
- `pages/admin/products.html` goes live on push. No phase in this plan pushes it.
- Do not edit `brainPulseSensors.ts`, `brain-ebay-pulse`, `js/shared/adminNav.js`, `ebay-manage-listing`, `ebay-manage-ads`, `brainExperimentCore.ts`, or `amazonAuthUtils.ts`.
- Do not run beside another plan that is editing `brain-safe-act`, `brainPulseUtils.ts`, `brainLogCore.ts`, or `pages/admin/products.html`. Order is 27, 29, 30, then this plan.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Does the first smoke publish? | No. Phase 13 creates a draft and removes it with `discard_draft`. Phase 14 publishes one SKU you pick, then turns the act flag off. |
| Floor module missing? | Phase 1 does not promote. Do not copy the formula. |
| Amazon and TikTok in this plan? | No. PACKS.md only. `amazon_listed` and `tiktok_listed` are false. No API calls. |
| Do-not-list coins on the site? | Yes, site coverage may be true. eBay create is refused. |

## Shared files

Edits `supabase/functions/brain-safe-act/index.ts`, `supabase/functions/_shared/brainPulseUtils.ts` (`PulseItem`), `supabase/functions/_shared/brainLogCore.ts` (`THEME_LEVERS`), and `pages/admin/products.html` (one mount). Adds `_shared/brainListingDraft.ts` and `js/admin/products/listingDraft.js`. Calls `ebay-manage-listing` (`create_item`, `create_offer`, `publish`, `discard_draft`) and, when `relist_action` is `ready_to_relist`, `relist-ebay-from-product`. Does not edit those functions, `js/shared/adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts`, `ebay-manage-ads`, or `amazonAuthUtils.ts`.

## Parallel chats

```text
OK:   phases 2, 3, and 4 (all P, different files) after phase 1
NOT:  solo beside anything; this plan beside any other editor of brain-safe-act, brainLogCore.ts, or products.html
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/28-listing-creation-pipeline-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`.
- Deploy is `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. Unauthenticated check is `node scripts/supabase/invoke-brain-pulse.mjs --fn brain-safe-act --unauth-check` (expects 401).
- `insertDecision` only with status `proposed` or `approved`. Confirm moves `approved` to `acted` through the plan 05 helper after the eBay call returns. Undo of an acted draft moves `acted` to `reverted` only when `discard_draft` succeeds. Do not self-transition. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. Theme `listing_create` is on `PulseItem["theme"]` and `THEME_LEVERS` in `brainLogCore.ts`. Do not edit `BELL_THEME_PAGES`.
- Smoke rows set `payload.is_test` true where the row is synthetic. The live eBay draft is a real listing action; do not mark the live product `is_test`.
- Fail closed unless `ebay_do_not_list === false`. A `siteBackorderGuard` error refuses. Never auto-end a listing. Never call `withdraw`.
- Solo locks: `brain-safe-act/index.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `pages/admin/products.html`. Do not edit `brain-ebay-pulse`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- Preview writes a decision and one bell. A preview that the guard refuses writes the refusal decision and zero eBay calls.
- Reserved migration prefix `20270215`. File: `20270215_v_brain_listing_coverage.sql`. Phase 1 confirms no file and no other plan already uses `20270215`. Do not take plan 27's `20270214` or plan 29's `20270216`.
- Price only by calling `evaluatePriceFloor`. Bundle variants only from `rule_type = 'virtual_bundle'`.
- `brain-safe-act` stays admin JWT. Do not call the create modes with `invoke-brain-pulse.mjs`.

## How to execute

1. Wait until plans **14**, **15**, **16**, **17**, and **27** are `Done` and `brainPolicy.ts`, `brainPriceFloor.ts`, and `siteBackorderGuard.ts` exist. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 28-listing-creation-pipeline"`. Smojo verifies 14, 15, 16, 17, and 27 are `Done` and no conflicting `brain-safe-act` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/listing-creation-pipeline phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at gated phases 12–14 for Justin's go in that chat. Standing go does not cover a live listing write. After go, run the local CLI in the PROMPTS block. Never `supabase db push`. Do not push `products.html`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## ENDGAME notes

The map's depends are 14, 15, and 27, and the gate is marketplace writes. This README also hard-requires 16 (`evaluatePriceFloor`) and 17 (`siteBackorderGuard`), and it gates the view apply and the `brain-safe-act` deploy. It does not push the products page. The phase-count paragraph in ENDGAME still stops at plan 24. This plan does not edit ENDGAME. Plan 24 is not the final close (plan 40 is).

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#28-listing-creation-pipeline`](../INSPIRATION.md#28-listing-creation-pipeline). Sources: [`../inspiration/`](../inspiration/).
