# KK Brain — pricing and ads acts

**Goal:** Propose price, ad-rate, and Best Offer changes inside a profit floor, confirm each one, and allow bounded automatic price changes only after Justin's trust milestone.

**Done when:** One live act on one listing (price, ad rate, or Best Offer) is confirmed, verified, and undone, with a decision row and an experiment. A negative-profit sale is refused. Bounded auto stays off. No listing is ended. Every earlier PHASES row is Done.

**Status:** Done (2026-12-09)

**Auto-chain:** off

**Gated phases:** 11, 12

**Auto-run-gated:** off

Phase 12 writes price, ads, or Best Offer on one live listing. Standing go does not cover that write.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`RUNBOOK.md`](RUNBOOK.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · [`../14-listing-acts/`](../14-listing-acts/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../07-learning-loop/`](../07-learning-loop/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Ads and price move profit directly. The shop can already set an ad bid and an offer price. This plan puts a floor under those writes, asks every time until the milestone, and keeps undo.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Constraints still said 05/07/09 artifacts might be missing; phase 1 promoted without a hard Depends gate. | Hard-stop unless **07 + 09 + 14** are `Done` and `brainLog` / experiments / settings / plan-14 text columns exist. |
| `THEME_LEVERS` locked only on `brainPulseUtils.ts` (live map is `brainLogCore.ts`). | Wire `price_draft` on `PulseItem` **and** `brainLogCore` `THEME_LEVERS`. |
| Shared-files / Execution-locks contradicted each other on pulse + `adminNav`. | One ownership story: edit utils + log core + `adminNav` for this theme; do not edit pulse sensors / pulse function. |
| Gated PROMPTS 11–12 said “Auto runs…” and pasted Pulse/Cron CLI this plan never uses; close used `-Chain`. | Owner-go CLI for migration + `brain-safe-act` deploy/401 and price/ad/offer smoke; close Done without `-Chain`. |
| Draft levers `ebay_ad_rate` / `ebay_best_offer` are not in live `canonicalLever`. | Use tokens already mapped: `ebay_price` → `price`, `ebay_ads` → `ads`, `best_offer` → `ship_offer`; days only from `windowFor`. |
| Smojo slug used `brain/pricing-ads-acts`. | `"complete plan 16-pricing-ads-acts"`. |

## Phase 1 findings (2026-12-09)

- **Depends:** plans 07 (Done 2026-12-07), 09 (Done 2026-12-07), 14 (Done 2026-12-08). `_shared/brainLog.ts` exists; `brain_experiments` (20261220), `brain_settings` (20261222), and plan 14 `before_text` / `after_text` / `lever` on `brain_act_log` (20270201) exist. Indexes (plan README, `docs/plans/README.md`, `docs/plans/brain/README.md`, roadmap) are Active. Auto-chain on, Auto-run-gated off. No conflicting Active plan: 10, 14, 15 are Done.
- **Bid clamp:** `ebay-manage-ads` `normalizeBidPct` clamps to min 2.0 and max 100.0 (default 2.0). A 0% ad must use `remove_listing_ad`, never a 0 bid.
- **Ads read writes:** `get_listing_ad` (with `productCode`) and `sync_listing_ad` call `persistProductAd` / `clearProductAd`, which write `products.ebay_ad_id`, `ebay_ad_rate_pct`, `ebay_ad_synced_at`. Preview reads the stored `products.ebay_ad_rate_pct` and never calls these.
- **Price write:** `ebay-manage-listing` `update_offer` takes `priceCents` (must be > 0) and `bestOfferTerms` (`bestOfferEnabled`, `autoAcceptPrice`, `autoDeclinePrice`). It has **no preview / dry-run flag**, so preview must not call it.
- **Do-not-list caveat:** `_shared/ebayDoNotList.ts` `loadEbayDoNotListProductIds` logs and returns an **empty Set on lookup error**. The price guard must fail closed (refuse on error, clear only when `ebay_do_not_list === false`).
- **Settings flags:** `brain_settings` has `acts_enabled` (kill switch), `act_type_enabled` jsonb (per-act keys; seed only `ebay_qty_lower`, later acts such as `support_send` / `ebay_bundle_create` are read by key), `daily_caps` jsonb, `fail_streak_limit`, `usage_week_pct`. **No auto flag** for bounded auto-price, so `price_auto` returns `auto_not_configured`. Do not add columns.
- **Function count:** `supabase/config.toml` has **18** `[functions.*]` blocks. This plan extends `brain-safe-act` only.
- **Migration prefix:** `20270203` is free (no file or reference in `supabase/migrations/`).
- **Lever tokens:** live `canonicalLever` in `_shared/brainExperimentCore.ts` already maps `ebay_price` -> `price`, `ebay_ads` -> `ads`, `best_offer` -> `ship_offer`. Days come from `windowFor` (`ship_offer` 14-21, default 21).

## Phase 2 function-cap decision (2026-12-09)

- **Extend `brain-safe-act`** with the price modes (`price_preview`, `price_confirm`, `price_undo`, `price_auto`). **No new edge function** and no new `[functions.*]` block; `supabase/config.toml` stays at 18.
- **No new cron.** Nothing reprices on a schedule; every act is propose then confirm from the bell.
- **Usage class: light** (deterministic floor math, DB reads, one marketplace call per confirmed act; no model reprice). Keeps running past the ~70% weekly throttle per `01-foundation/USAGE.md`.
- **`verify_jwt` stays `false`** for `brain-safe-act` (in-code auth from plan 11 phase 3 is the guard). `config.toml` not edited.


## Phase 6 notes (2026-12-09)

- **Modes:** `price_preview` (DB-only; stored `ebay_price_cents` / `ebay_ad_rate_pct`; writes one proposed decision with the real lever token + one `price_draft` bell, idempotent `dedupe_key`) and `price_confirm` (one `update_offer`, `set_listing_ad`, or `remove_listing_ad`). Rules in `supabase/functions/_shared/brainPriceAct.ts`.
- **Act type / seatbelts:** `ebay_price_act` (one family for all three levers; `brain_act_log.lever` carries `ebay_price` / `ebay_ads` / `best_offer`). Runs only when `brain_settings.act_type_enabled.ebay_price_act = true` and `daily_caps.ebay_price_act` is set; until then both modes refuse `act_type_disabled` / `daily_cap_unconfigured`. The $25 movement and 5-listing caps sit on top.
- **Best Offer before-terms:** the DB stores no Best Offer terms, so preview takes optional `current_best_offer` (default off) and the act row keeps both sides as JSON in `before_text` / `after_text`.
- **Landed CPI:** `unit_cost` + supplier ship per unit from `weight_g` (same formula as the finance view). Missing `unit_cost` refuses `floor_unknown`.

## Phase 8 notes (2026-12-09)

- **Bounded auto ships off.** Mode `price_auto` in `brain-safe-act` is admin-only and read-only: it never calls eBay, writes no rows, and adds no cron. Rules in `supabase/functions/_shared/brainPriceAuto.ts`.
- **Gate:** it refuses unless at least **20** applied `ebay_price` acts (`ebay_price_act`, not an undo row) have no undo **and** the plan 09 `brain_settings` auto flag is true. Phase 1 found no such flag, so `PRICE_AUTO_SETTINGS_FLAG` is `null` and every call returns `auto_not_configured` (with the milestone count). No column was added to `brain_settings`.
- **Price only:** `ebay_ads` / `best_offer` (or `ad_pct` / `best_offer` fields) refuse `auto_price_only`. Even an eligible verdict refuses `auto_no_writer`: plan 16 ships no auto writer, every change is confirmed in the bell.

## Not this plan

- Ending a listing (`withdraw`, `delete_item`, `delete_offer`).
- Title or description edits (plan 14). Do not break those modes.
- Bundle creates (plan 15).
- Changing `normalizeBidPct`. Its minimum is 2%. Zero percent is `remove_listing_ad`, not a 0 bid.
- A new edge function, or a cron that reprices overnight.
- Scraping competitors. Ban risk stays first. "Compete context" means bundle and margin context from our own orders, not an eBay page scrape.
- Adding columns to `brain_settings` for bounded auto (refuse with `auto_not_configured` if plan 09 has no flag).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **07**, **09**, and **14** Done. Decision log from plan 05 (already Done). Phase 1 stops otherwise. |
| Floor | Soft ~$2 profit per sale after landed CPI, fees, ads, and outbound shipping, with bundle context: do not force $2 if the 2-pack clears and the single would never sell. Never allow a negative-profit sale. |
| Price path | `ebay-manage-listing` action `update_offer` with `priceCents`. No preview flag. Sale-price lock errors already exist in that file. Preview must not call `update_offer`. |
| Ads path | `ebay-manage-ads` actions `set_listing_ad` and `remove_listing_ad`. `normalizeBidPct` clamps to 2.0–100.0, so 0% means remove the ad. |
| Ads read | `get_listing_ad` and `sync_listing_ad` write `products` ad fields. Preview must not call them. Read the stored rate (phase 1 names the column; the function writes `ebay_ad_rate_pct`). |
| Best Offer | `update_offer` `bestOfferTerms` (`bestOfferEnabled`, `autoAcceptPrice`, `autoDeclinePrice`). Auto-accept must sit on or above the floor. |
| Confirm | Every price, ad, and offer change is propose, then confirm. One lever per SKU. Lever tokens: `ebay_price`, `ebay_ads`, `best_offer`. Experiment days only from `windowFor('price' \| 'ads' \| 'ship_offer')`. |
| Bounded auto | Code only, default off. It may run only after 20 confirmed `ebay_price` acts with none reverted, and only if plan 09's settings flag for that auto path is on. If 09 has no such flag, auto stays refused (`auto_not_configured`). Do not add columns to `brain_settings`. |
| Seatbelts | Kill switch and per-act flags from plan 09, fail closed. Also stop when today's absolute price movement would pass $25 or today's changed listings would pass 5 (shrug defaults). |
| Undo | Price, ad, and Best Offer each restore the previous value. Ad undo recreates the previous bid (minimum 2%) or removes the ad if it was off. |
| Do-not-list | Fail closed unless `ebay_do_not_list === false`. On lookup error refuse (never treat `loadEbayDoNotListProductIds` empty-on-error as clear). |
| Audit | Decision row and `brain_act_log` row on every act. |
| Usage | Deterministic floor math is **light**. No new cron. No model reprice. |
| Function cap | Extend `brain-safe-act`. Do not add a function. |

## Constraints

- Depends are hard: plans **07**, **09**, and **14** Status must start with `Done`. Require live `_shared/brainLog.ts`, `brain_experiments`, `brain_settings`, and plan 14's `before_text` / `after_text` / `lever` columns — do not recreate them.
- Plan 14 owns listing text modes. This plan adds numeric snapshot columns with `IF NOT EXISTS` so a price is not parsed out of a title. Do not break `listing_*` modes.
- First live act matches plan 04 phase 7: one listing, both directions, then stop.
- Backorder SKUs are not marketplace-priced. Phase 1 records the flag if it finds one. Do not invent it.
- Theme wiring only: add `price_draft` to `PulseItem["theme"]` in `brainPulseUtils.ts` **and** `THEME_LEVERS.price_draft` in `brainLogCore.ts`. Do not edit `brainPulseSensors.ts` or `brain-ebay-pulse`. Do not edit `pages/admin/brain.html` (plan 10). Do not edit `ebay-manage-ads` or `ebay-manage-listing`.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| What is the trust milestone for bounded auto-price? | First 20 confirmed price acts with no revert. Auto still stays off until the settings flag is on. |
| Max dollars moved per day, and max listings changed per day? | $25 absolute price delta per day, and 5 listings per day. |
| May auto also change ads or Best Offer? | No. Auto is price only. Ads and offers stay confirm-each. |

## Shared files

Touches `supabase/functions/brain-safe-act/index.ts` (phases 6–8, solo), `js/shared/adminNav.js` (phase 9 — `BELL_THEME_PAGES.price_draft` + Confirm/Undo for that theme only), `brainPulseUtils.ts` (`PulseItem` theme union), and `brainLogCore.ts` (`THEME_LEVERS`). Calls `ebay-manage-ads` and `ebay-manage-listing` and does not edit them. Does not edit `brainPulseSensors.ts`, `brain-ebay-pulse`, or `pages/admin/brain.html`. Do not run beside plan 14 or plan 15 (same act function / bell file), or beside plan 10 while `adminNav.js` is Active. Run only after plan 14 is Done.

## Parallel chats

```text
OK:   after phase 2, phase 3 (SQL) beside phase 4 (floor math)
NOT:  phases 6-9 beside anything; this plan beside 14 or 15
```

Safe beside plan 13 (except when `adminNav.js` is Active elsewhere).

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/16-pricing-ads-acts-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- Theme `price_draft`: add to `PulseItem["theme"]` in `brainPulseUtils.ts` and `THEME_LEVERS.price_draft` → `price` in `brainLogCore.ts` (decision row still stamps the real lever: `ebay_price` / `ebay_ads` / `best_offer`). Phase 9 adds `BELL_THEME_PAGES.price_draft` in `adminNav.js` (this plan owns that key; do not run beside plan 10).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing. Never treat `loadEbayDoNotListProductIds` empty-on-error as clearance.
- Solo locks for this plan: `brain-safe-act`, `js/shared/adminNav.js`, `brainPulseUtils.ts`, `brainLogCore.ts`. Do **not** edit `brain-ebay-pulse` or `brainPulseSensors.ts` in this plan.
- A preview that finds nothing writes zero rows (or a clear refuse reason) — never a silent marketplace call.
- Reserved migration prefix `20270203`. Phase 1 confirms no file already uses it. A second file uses a letter suffix.
- Floor profit uses settled finance only: `finance_status` in (`complete`, `estimated_no_ad_fee`). Single-SKU means `COUNT(DISTINCT product_code) = 1`. Exclude unmapped lines (`line_items_raw.product_id IS NULL`) via the `orders_raw` session bridge. Do not treat those as zero-profit sales.
- Lever tokens must already map in live `canonicalLever`: `ebay_price` → `price`, `ebay_ads` → `ads`, `best_offer` → `ship_offer`. Days only from `windowFor`. Do not hardcode 14 or 21. Do not invent `ebay_ad_rate` / `ebay_best_offer` unless this plan also adds those aliases in `brainExperimentCore` (prefer the existing tokens).
- 0% ads means `remove_listing_ad`, not a 0 bid. Bounded auto stays off. Do not add columns to `brain_settings`.

## How to execute

1. Wait until plans **07**, **09**, and **14** are `Done`. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 16-pricing-ads-acts"`. Smojo verifies 07+09+14 are `Done` and no conflicting `brain-safe-act` / `adminNav.js` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/pricing-ads-acts phase N` (one phase per chat; parallel prep chats update `PHASES.md` via `mark-phase.ps1`).
4. **Auto-run-gated:** off. Smojo stops at gated phases 11–12 for Justin's go in that chat (standing go does not cover a live write). After go, run the local CLI in the PROMPTS block — never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#16-pricing-ads-acts`](../INSPIRATION.md#16-pricing-ads-acts). Sources: [`../inspiration/`](../inspiration/).
