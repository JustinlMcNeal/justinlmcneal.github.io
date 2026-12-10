# KK Brain — site pod

**Goal:** Feed KK storefront profit, coupons, reviews, and CTA scans into Pulse, and let Justin approve site-only fire sales and site-only backorder flags without those SKUs reaching eBay or Amazon.

**Done when:** Site themes show in the daily Pulse build; one approved fire sale creates a site `promotions` row and undo deactivates it; a `site_only_backorder` flag blocks marketplace relist and qty raises; CTA rotation stays a proposal; storefront backorder copy reads 4–6 weeks; `docs/ops/brain-site-pod.md` is linked. Every earlier PHASES row is Done.

**Status:** Done (2026-12-09)

**Auto-chain:** off

**Gated phases:** 9, 10

**Auto-run-gated:** off

Phase 9 applies SQL, redeploys pulse/qty paths, and (with owner go) pushes storefront copy to main. Phase 10 creates a live site promotion. Standing go does not cover those writes.

**Links:** [`PHASES.md`](PHASES.md) · runbook [`brain-site-pod.md`](../../../ops/brain-site-pod.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · [`../01-foundation/MARKETING-CONTEXT.md`](../01-foundation/MARKETING-CONTEXT.md) · [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · [`../06-sku-score/`](../06-sku-score/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../10-brain-page/`](../10-brain-page/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

The site is the highest-margin channel and the place backorder is allowed. eBay Pulse already runs from `brain-ebay-pulse` and `_shared/brainPulseSensors.ts`. This plan adds site sensors and two approve-then-act paths. It does not add an edge function: the project already hit the 100-function cap (`02-ebay-pulse` and `04-safe-acts` evidence).

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Soft Depends on 06/10; phase 7 used settings/log “if present.” | Hard-stop unless **06 + 09 + 10** are `Done` and `brainLog` / `brain_settings` / `pages/admin/brain.html` exist. |
| `THEME_LEVERS` locked only on `brainPulseUtils.ts`. | Wire four site themes on `PulseItem` **and** `brainLogCore` `THEME_LEVERS`. |
| Shared-files said no `adminNav.js`, but new bell themes need deep-links; Execution-locks listed unused `brain-safe-act`. | Own `BELL_THEME_PAGES` for the four site themes only; solo locks = pulse / sensors / utils / log core / relist+qty / `adminNav` / `brain.html`. Modes live on `brain-ebay-pulse` (no new function). |
| Phase 8 PROMPTS omitted the locked 4–6 week copy change. | Phase 8 updates `KK_BACKORDER_WEEKS` + any remaining 3–4 week copy; phase 9 owner-go push makes it live. |
| Gated PROMPTS said “Auto runs…” and pasted Cron this plan never schedules; close used `-Chain`. | Owner-go CLI for SQL + deploy/401 + site smoke; close Done without `-Chain`. |
| Smojo slug used `brain/site-pod`. | `"complete plan 17-site-pod"`. |

## Phase 1 findings (2026-12-09)

- **Deps:** 06-sku-score Done (2026-12-07), 09-trust-and-seatbelts Done (2026-12-07), 10-brain-page Done (2026-12-08). `_shared/brainLog.ts`, `brain_settings` (`20261222_brain_settings.sql`), and `pages/admin/brain.html` exist. Plan is Active with **Auto-chain:** off in the README, both indexes, and the roadmap; **Auto-run-gated:** stays off.
- **Profit filter:** site slice = `v_order_summary_plus.profit_cents` where `stripe_checkout_session_id` does not start with `ebay_api_` or `amazon_` (`js/admin/lineItemsOrders/api.js` lines 144-145, 443, 484, 582). View is defined in `20260822_update_order_summary_landed_cpi.sql` (built on `v_order_financials`).
- **Cost column:** `products.unit_cost` (USD numeric) with variant override `product_variants.unit_cost_override_cents`; per-unit landed CPI via `order_supplier_ship_per_unit_usd(weight_g)`. View exposes `product_cost_total_cents` and `label_cost_cents`.
- **products.id type:** UUID (FKs `REFERENCES public.products(id)` are UUID). Matches `promotions.scope_data UUID[]`. `reviews.product_id` is TEXT = `products.code`.
- **promotions:** `20251221_create_promotions.sql` — `code` unique, `type` in percentage/fixed/bogo/free-shipping, `value`, `scope_type` (all/category/tag/product), `scope_data UUID[]`, `usage_limit`, `usage_count`, `start_date`, `end_date`, `is_active`, `is_public`.
- **direct15:** not in any migration or seed SQL. Only referenced in `js/admin` label code (`labelPrint.js`, `workspaceLabels.js`). Treat as absent from repo seed data; sensors note it, nobody creates it.
- **reviews:** `20260226_create_reviews.sql` — `rating` 1-5, `status` pending/approved/rejected.
- **CTA:** `20260517_b_cta_label_links_scans.sql` — `cta_label_links` / `cta_label_scans` with `order_source` (kk/ebay/amazon/unknown) and `label_type` (review_cta/channel_cta). `20260420_phase7_analytics_daily.sql` present.
- **site_only_backorder:** no migration adds it. Only read defensively in `_shared/brainRevive.ts` / `brainReviveCore.ts` (select * so a missing column never throws). Phase 4 adds it.
- **Backorder copy:** `js/shared/kkAvailableStock.js` `KK_BACKORDER_WEEKS = "3–4 weeks"` (plus 3–4 week comments at lines 5 and 57) vs the locked 4–6 weeks. Phase 8 changes it.
- **Theme wiring:** `PulseItem["theme"]` union in `brainPulseUtils.ts` (line 7); `THEME_LEVERS` in `brainLogCore.ts` currently has no site themes. Use the default map (`site_profit`→price, `site_coupon`→promo, `site_review`→support, `site_cta`→promo).
- **Function cap:** 100 (plan 02 EVIDENCE/RUNBOOK: hit the cap, `sync-pinterest-boards` retired to deploy `brain-ebay-pulse`; plan 04 same constraint). `supabase/config.toml` has 18 `[functions.*]` blocks; repo has 101 function dirs (excluding `_shared`). Create zero functions.
- **Prefix 20270204:** free (no migration uses it).
- **Guard call sites (phase 6), beside `ebay_do_not_list`:** eBay relist `supabase/functions/_shared/ebayRelistFromProduct.ts`; eBay qty push `supabase/functions/_shared/saleChannelSyncEbayTarget.ts` (do-not-list check ~line 242; used by `saleChannelSyncOrchestrator.ts` / `process-sale-channel-sync-queue`) and `supabase/functions/sync-ebay-inventory-quantity`; Amazon qty push `supabase/functions/_shared/saleChannelSyncAmazonTarget.ts` and `supabase/functions/sync-amazon-inventory-quantity` (Amazon has no do-not-list check today; add the guard at the qty-raise point).

## Phase 6 notes (2026-12-09)

- Guard wired beside existing refuses in every file phase 1 named (none skipped): eBay relist `_shared/ebayRelistFromProduct.ts` (after the `ebay_do_not_list` refuse); eBay qty `_shared/saleChannelSyncEbayTarget.ts` (after do-not-list, before variation/single paths; now selects `ebay_current_qty` so sale decrements stay allowed) and `sync-ebay-inventory-quantity` (variation mode + bulk candidate filter); Amazon qty `_shared/saleChannelSyncAmazonTarget.ts` and `sync-amazon-inventory-quantity` (bulk filter, plus `inactive_restock` treated as relist).
- Refusals return `skipped` / 409 with the guard reason token. Lowers toward 0 stay allowed. Nothing ends a listing.
- Fail closed: until phase 9 applies `20270204_site_only_backorder.sql`, a redeployed function would refuse every qty raise and relist. Apply the column **before** redeploying (phase 9 order).
- Proof: `node scripts/brain/17-site-pod-p6-selftest.mjs` (12 checks). Not deployed.

## Phase 7 notes (2026-12-09)

- Modes live in pure `_shared/brainSiteActCore.ts` (`runSiteAct`), dispatched on `brain-ebay-pulse` right after auth and BEFORE every other mode and `runAllSensors`. Admin JWT only (cron / service key => 403).
- Body: `product_id` or `product_code`; fire sale takes optional `pct` (5-50, default 20) and `days` (1-30, default 14); undo takes `promotion_id`; flag takes `on: true|false`; `is_test: true` stamps smoke decisions.
- Confirm writes one `promotions` row (code `FIRE-<SKU>-<yyyymmdd>-<tail>`, percentage, product scope) then a decision (lever `promo`, approved -> acted); a failed decision write deactivates the row. Undo only touches `FIRE-*` rows and reverts the decision. Flag writes `products.site_only_backorder` + decision (lever `qty`).
- Settings fail closed: confirm and flag-on need `acts_enabled`, `act_type_enabled.site_fire_sale` / `site_backorder_flag` true and a `daily_caps` entry for each. Until Justin sets those in `brain_settings`, they refuse (`act_type_disabled` / `daily_cap_unconfigured`). Undo and flag-off only need readable settings.
- Flag refuses (`flag_unreadable`) until phase 9 applies `20270204_site_only_backorder.sql`.
- Proof: `node scripts/brain/17-site-pod-p7-selftest.mjs` (22 checks). Not deployed.

## Phase 9 notes (2026-12-09)

- Owner go: Justin "go phase 9" (2026-12-09).
- SQL: `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270204_site_only_backorder.sql` -> APPLIED. `information_schema.columns`: `products.site_only_backorder` boolean, NOT NULL, default false. Applied before any redeploy (guard fails closed).
- Redeployed (all already deployed; zero new functions): `brain-ebay-pulse` v12->v13 (`--no-verify-jwt`, matches config.toml), `sync-ebay-inventory-quantity` v24->v25, `sync-amazon-inventory-quantity` v16->v17, `process-sale-channel-sync-queue` v19->v20 (imports `saleChannelSyncOrchestrator` -> eBay/Amazon targets), `relist-ebay-from-product` v14->v15 (imports `ebayRelistFromProduct.ts`). The four sync/relist functions kept gateway `verify_jwt=true` (deployed without `--no-verify-jwt` so their JWT gate did not loosen).
- Deployed function count 98 before / 98 after; `[functions.*]` blocks in config.toml 18 -> 18.
- Unauthenticated POST `brain-ebay-pulse` `{"mode":"preview"}` -> 401; `{"mode":"site_fire_sale_preview"}` -> 401.
- Pushed plan 17 code + docs to main (storefront 4-6 week copy in `js/shared/kkAvailableStock.js` + `js/pages/shipping/state/constants.js`); unrelated dirty files left unstaged. No fire sale, no flags set, no marketplace writes.

## Phase 10 notes (2026-12-09)

- Owner go: Justin "GO YOU PICK" (2026-12-09 18:57 ET). Full log: [`EVIDENCE.md`](EVIDENCE.md).
- Fire sale KK-0099 20%/14d: promotion `42a4f67c-b8fd-49d7-8ff9-f1aec727370f` (`FIRE-KK0099-20261210-OB9N`) created is_active true, then undone -> is_active false; decision `cca49490-51cd-42bc-b4eb-c5af90ba7ab7` reverted.
- Flag KK-1013: site_only_backorder true (decision `d71ee8d0-d44d-49ad-b488-92f704bfbf67`) then false (decision `242d75af-2df5-453b-b52e-6b89dddc7dc2`). All is_test.
- No marketplace qty change on either SKU (neither listed on eBay/Amazon).

## Not this plan

- SMS sends (`send-sms`, `sms-*`). SMS stays deprioritized (FISCAL).
- Social creative, Higgsfield, or posting (plan 22, ~$200 gate).
- eBay markdown, ads, or ending listings (end-listing stays human; eBay markdown is plan 16).
- Amazon enablement (plan 21).
- Changing the 15% offer percent or reprinting `imgs/packing-label.png`.
- Ordering a parcel (plan 13 proposes; nothing here purchases).
- A new edge function, or edits to `brain-safe-act` / `ebay-manage-listing` / `ebay-manage-ads`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **06**, **09**, and **10** Done. Decision log from plan 05 (already Done). Phase 1 stops otherwise. |
| Profit | Orders-page profit is the only profit figure. Site slice = `v_order_summary_plus.profit_cents` where `stripe_checkout_session_id` does not start with `ebay_api_` or `amazon_` (same split as `js/admin/lineItemsOrders/api.js`). `analytics_daily` channel `website` is units and revenue context, not a second profit SOT. |
| Pod shape | Policy pack plus actuators. Do not clone a site department (ORG). |
| Backorder | Intentional hack-order is site only (CHANNELS). Ordinary OOS still uses plan 04 lower-only qty. |
| Backorder wait | **Locked 4-6 weeks (owner, 2026-12-06).** Under-promise: ~7 days door time plus a consolidated parcel. Storefront copy moves from 3-4 to 4-6 weeks in phase 8 and goes live on owner-go push in phase 9. |
| Do-not-list | Never acted onto eBay. Site sale of those SKUs is allowed (coins already sell on the site). Marketplace guards still fail closed on `ebay_do_not_list` elsewhere. |
| Fire sale | Propose, then Justin confirms. Site `promotions` row only. Soft bar ~$2 profit per sale after the discount, with bundle context. Decision lever token that store/`THEME_LEVERS` can stamp (default `promo`). |
| CTA | 15% via `direct15` (marketplace) and review unlock (KK orders). Rotation is copy and packing-insert notes, propose-only. |
| Writes | Decision log (plan 05) and kill switch plus caps (plan 09). Unreadable settings fail closed. |
| Cap | Redeploy `brain-ebay-pulse` and existing sync functions phase 6 changes. Create zero functions. Site act modes branch **before** `runAllSensors` on `brain-ebay-pulse`. |
| Usage | Sensors and fire-sale confirms are light (rules, no model). |

## Constraints

- Confirmed surfaces to read, not rewrite: `share-coupon` and `coupon-upgrade` (`promotions`), `send-review-request` and `submit-review` (`reviews`, `review_requests`), `create-cta-label-link`, `cta-label-redirect`, `track-cta-label-print` (`cta_label_links`, `cta_label_scans`, `cta_label_prints`), `create-checkout-session`, `stripe-webhook` (source channel `kk`), `analytics-aggregate` (`analytics_daily`).
- No `site_only_backorder` column exists in repo migrations today. Phase 4 adds it. Do not invent a second flag name.
- Storefront copy in `js/shared/kkAvailableStock.js` says 3–4 weeks (`KK_BACKORDER_WEEKS`). CHANNELS and the owner lock the policy at 4–6 weeks, so phase 8 changes the copy.
- `promotions` (migration `20251221_create_promotions.sql`): `type` percentage, `scope_type` product, `scope_data` uuid array, `usage_count`. Later RLS hardening is in `20261104_security_phase4_policy_function_storage_hardening.sql`. The act uses the service role.
- Guard refuses relist and qty raises. It may still allow a lower toward 0 so plan 04 can zero an accidental live listing. It never ends a listing.
- `pages/admin/brain.html` must already exist (plan 10 Done). Phase 8 mounts Site there; do not recreate the page shell.
- Virtual bundle qty math (`virtualBundleChannelQty.ts`) stays untouched.
- Theme wiring: add `site_profit`, `site_coupon`, `site_review`, `site_cta` to `PulseItem["theme"]` **and** `THEME_LEVERS` in `brainLogCore.ts`. Do not invent a second profit SOT.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Fire-sale depth and length? | 20% off, 14 days, only when the site soft bar still clears. |
| Which SKUs are hack-order? | None until you flag them. Zero stock alone does not set `site_only_backorder`. |

## Shared files

Touches `supabase/functions/_shared/brainSiteSensors.ts` (new), `siteBackorderGuard.ts` (new), `brainPulseUtils.ts`, `brainPulseSensors.ts`, `brainLogCore.ts` (`THEME_LEVERS`), `brain-ebay-pulse/index.ts` (site modes before `runAllSensors`), `ebayRelistFromProduct.ts` + the eBay/Amazon qty push paths phase 1 names, `js/shared/adminNav.js` (`BELL_THEME_PAGES` for the four site themes → Brain Site panel only), `pages/admin/brain.html` (Site mount), `js/admin/brainSite.js` (new), and `js/shared/kkAvailableStock.js` (backorder weeks). Does **not** touch `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`. Do not run beside any Active plan editing pulse / sensors / utils / `adminNav.js` / qty-relist files (serialize with 12–16 neighbors).

## Parallel chats

```text
OK:   after phase 1, phase 2 (sensors) beside phase 4 (migration file)
NOT:  phases 3, 6, 7, 9, 10 beside anything; this plan beside another Active pulse editor
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** off. It leaves **Auto-run-gated** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/17-site-pod-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- Themes `site_profit` / `site_coupon` / `site_review` / `site_cta`: add to `PulseItem["theme"]` and `THEME_LEVERS` in `brainLogCore.ts` (`site_profit` → `price`, `site_coupon` → `promo`, `site_review` → `support`, `site_cta` → `promo` unless phase 1 findings justify a tighter map). Phase 8/9 deep-links: `BELL_THEME_PAGES` for those four keys → Brain Site panel. Store path stamps levers via `THEME_LEVERS` (same as plan 13 restock — sensors stay compute/propose; do not double-`insertDecision` from the sensor).
- Site act modes on `brain-ebay-pulse` (`site_fire_sale_*`, `site_backorder_flag`) branch **before** `runAllSensors`. Keep modes `preview`, `send`, and `store`.
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed when `site_only_backorder` cannot be read. Never auto-end a listing. Marketplace do-not-list elsewhere still fail closed unless `ebay_do_not_list === false`.
- Solo locks for this plan: `brain-ebay-pulse`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, relist/qty paths phase 1 names, `js/shared/adminNav.js`, `pages/admin/brain.html`. Do **not** edit `brain-safe-act`.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270204`. Phase 1 confirms no file already uses it. A second file uses a letter suffix.
- `reviews.product_id` is TEXT and joins `products.code`, not `products.id`.
- Profit reads use `complete` and `estimated_no_ad_fee` only. Do not invent a second profit figure.

## How to execute

1. Wait until plans **06**, **09**, and **10** are `Done`. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 17-site-pod"`. Smojo verifies 06+09+10 are `Done` and no conflicting pulse/`adminNav` plan is `Active`, sets `**Status:** Done (2026-12-09)` and `**Auto-chain:** off` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/site-pod phase N` (one phase per chat; parallel prep chats update `PHASES.md` via `mark-phase.ps1`).
4. **Auto-run-gated:** off. Smojo stops at gated phases 9–10 for Justin's go in that chat (standing go does not cover deploy/push or a live promotion). After go, run the local CLI in the PROMPTS block — never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#17-site-pod`](../INSPIRATION.md#17-site-pod). Sources: [`../inspiration/`](../inspiration/).
