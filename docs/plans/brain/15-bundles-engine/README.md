# KK Brain — bundles engine

**Goal:** Find bundle and buy-2 changes where the profit math clears, draft them, and push only after Justin confirms, using the tools that already shipped the first 2-packs.

**Done when:** One confirmed bundle act is live on one listing or one existing buy-2 group, logged as `new_bundle` or a discount experiment, with undo where the act has one. Do-not-list was respected. No listing was ended. Every earlier PHASES row is Done.

**Status:** Done (2026-12-09)

**Auto-chain:** off

**Gated phases:** 10, 11

**Auto-run-gated:** off

Phase 11 pushes one live bundle or discount. Standing go does not cover that write.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`RUNBOOK.md`](RUNBOOK.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../../ebay/01-bundles/README.md`](../../ebay/01-bundles/README.md) · [`../../ebay/01-bundles/MATH.md`](../../ebay/01-bundles/MATH.md) · [`../../ebay/01-bundles/DISCOUNTS-AUDIT.md`](../../ebay/01-bundles/DISCOUNTS-AUDIT.md) · [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · [`../07-learning-loop/`](../07-learning-loop/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Dedicated 2-packs and the Beanies / Charms buy-2 groups already exist. This plan looks for the next candidate, checks the landed math, and asks before it creates a listing or edits a discount.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Constraints still said 05/07/09 artifacts might be missing; phase 1 promoted without a hard Depends gate. | Hard-stop unless 07+09 are `Done` and `brainLog` / experiments / settings exist. |
| `THEME_LEVERS` locked only on `brainPulseUtils.ts` (live map is `brainLogCore.ts`). | Wire `bundle_draft` on `PulseItem` **and** `brainLogCore` `THEME_LEVERS`. |
| Shared-files / Execution-locks contradicted each other on pulse + `adminNav` / `BELL_THEME_PAGES`. | One ownership story: edit utils + log core + `adminNav` for this theme; do not edit pulse sensors / pulse function. |
| Gated PROMPTS 10–11 said “Auto runs…” and pasted Pulse/Cron CLI this plan never uses; close used `-Chain`. | Owner-go CLI for migration + `brain-safe-act` deploy/401 and discount/create smoke; close Done without `-Chain`. |
| Discount logging said `bundle_discount` while Plan 07 canonical lever is `bundle`. | Act/experiment tokens use aliases that `canonicalLever` maps to `bundle`; days only from `windowFor('bundle')`. |

## Phase 1 findings (2026-12-09)

- **Deps:** plans 07 and 09 are `Done (2026-12-07)`. `_shared/brainLog.ts` exists; `brain_experiments` (20261220) and `brain_settings` (20261222) migrations exist. Plan, both indexes, and roadmap say **Active**; Auto-chain on, Auto-run-gated off.
- **ebay-manage-listing actions (all exist, all LIVE writes except get):** `create_item` (l.847), `create_offer` (l.937), `publish` (l.1021), `withdraw` (l.1510), `create_volume_discount` (l.2570), `get_volume_discount` (l.2670, read), `update_volume_discount` (l.2686). `delete_item` also exists (l.804). **No dry-run / preview flag** in the function (0 matches) — preview must stay Brain-side. This plan never calls `withdraw` or `delete_item`.
- **Component table:** `public.inventory_bundle_rules` (20260920_inventory_phase10a_bundle_preview.sql) with `bundle_variant_id`, `component_variant_id`, `rule_type = 'virtual_bundle'` (used by 20260930 phase10ac channel qty). Qty via RPC `get_channel_sync_available_qty(p_variant_id)` / `virtualBundleChannelQty.ts` (`getVirtualBundleChannelQty` returns null on error → refuse).
- **Locked pack prices:** Cat Ear KK-0017B **$24.99**, Fuzzy KK-0016B **$24.99**, Yogurt KK-0059B **$19.99**. Not repriced or relisted here.
- **Do-not-list caveat:** `loadEbayDoNotListProductIds` (`_shared/ebayDoNotList.ts`) returns an **empty Set on lookup error** (and `isEbayDoNotListProductCode` returns false on error). Bundle guards must fail closed: refuse on error, clear only when `ebay_do_not_list === false`.
- **Function count:** `[functions.*]` blocks in `supabase/config.toml` = **18**. No new function; extend `brain-safe-act`.
- **Migration prefix:** `20270202` is **free** (no file in `supabase/migrations`, no reference in functions).

## Phase 2 decision: function cap (2026-12-09)

- **Extend `brain-safe-act`.** No new edge function. `supabase/config.toml` stays at **18** `[functions.*]` blocks and is not edited by this plan.
- **`verify_jwt` stays `false`** on `[functions.brain-safe-act]` (in-code auth: service_role / x-cron-secret / admin JWT, plan 11 phase 3).
- **No new cron.** Detection runs only when Justin opens the draft (bell / admin), never on a schedule.
- **Usage class: light** (deterministic SQL + math, no model calls) per `01-foundation/USAGE.md`, so it keeps running past the ~70% weekly throttle.
- Phases 6-7 add modes to `brain-safe-act` only; deploy waits for gated phase 10.

## Phase 6 notes (2026-12-09)

- **Modes (in `brain-safe-act`, rules in `_shared/brainBundleAct.ts`):** `bundle_preview` (DB-only, never calls eBay: `brain_bundle_candidates()` + `products.ebay_do_not_list` / `weight_g` + earlier applied bundle acts, runs the phase 5 draft, writes one `proposed` decision + one `bundle_draft` bell with `decision_id` and dedupe_key `<ET date>[-smoke]:bundle_draft:discount:<group>:<old>-><new>`; nothing clears = refusal with a reason and zero rows). `bundle_confirm_discount` (`notification_id`) and `bundle_undo_discount` (`act_log_id`; mode `undo` on an `ebay_bundle_discount` row routes here too).
- **Lever token:** `bundle_discount` on the act row and bell payload; `canonicalLever('bundle_discount') = 'bundle'`; the decision lever is `bundle` via `THEME_LEVERS.bundle_draft`. Experiment days come only from `windowFor('bundle')`.
- **Undo field:** the previous percent is stored in **`brain_act_log.before_qty`** (integer percent; `after_qty` = new percent). `before_text` / `after_text` hold JSON `{promotion_id, percent, group_key, member_product_ids}`. Undo writes `before_qty` back with `update_volume_discount`, only while the live percent still equals `after_qty`.
- **Act type / seatbelts:** `ebay_bundle_discount` (confirm and undo share the family). It runs only when `brain_settings.act_type_enabled.ebay_bundle_discount = true` and `daily_caps.ebay_bundle_discount` is set; until then every mode refuses `act_type_disabled` / `daily_cap_unconfigured` (fail closed, no hard-coded cap). The act row's `lever` / `before_text` / `after_text` need `20270201_brain_act_log_text.sql` applied.
- **eBay route:** the same guarded `callManageListing`, with `checkBundleEbayAction` (only `get_volume_discount`, `update_volume_discount`, `create_volume_discount`). Confirm reads the live percent first and refuses on a failed read, a changed percent, or a promotion with more than one 2+ tier.
- **Defaults:** ad rate 10% (MATH.md tables) unless `ad_rate` is sent. Group current percent = audited 10% unless a later applied bundle act says otherwise. Beanies / Charms promotion ids and members come from DISCOUNTS-AUDIT; Mix & match is never drafted.
- **Phase 11 risk:** Beanies / Charms are `ORDER_DISCOUNT` promotions, but `update_volume_discount` adds a qty-1 0% rule and re-numbers tiers. Check the live smoke with `get_volume_discount` and undo right away if eBay rejects or changes the rule.

## Phase 7 notes (2026-12-09)

- **No-undo rule:** `no_undo: create is not reversed by ending the listing.` A confirmed new 2-pack stays up. This plan has no withdraw, end, `delete_item`, or `delete_offer` path, and none will be added for a create. Mode `undo` on an `ebay_bundle_create` act row (and `bundle_undo_discount` on one) refuses with code `no_undo`. Every `ebay_bundle_create` act row carries the note in its `error` field (applied rows: the note alone; failed rows: `<step>_failed: ...; no_undo: ...`) and `after_text` JSON has `undo: "none"`. Taking a pack down is a manual owner call outside Brain.
- **Mode (in `brain-safe-act`, rules in `_shared/brainBundleCreate.ts`, pure):** `bundle_confirm_create` (`notification_id` of a `bundle_draft` bell with `kind: "new_pack"`). It re-runs every check and fails closed: the pack shell `<single code>B` (e.g. KK-0042B) must already exist in `products` with exactly one `product_variants` row and active `inventory_bundle_rules` (`rule_type = 'virtual_bundle'`) that add up to 2 x the drafted single; locked packs KK-0016B / KK-0017B / KK-0059B and an already-listed shell (`ebay_listing_id` set or `ebay_status` active) are refused (never repriced or relisted). Do-not-list is read from `products` for the shell and every component (clear only when `ebay_do_not_list === false`; error or missing row refuses). Then the settings gate, one open experiment per SKU (single + pack), and an approvable decision.
- **Qty:** `get_channel_sync_available_qty(p_variant_id = pack variant)` only. Null, an RPC error, a non-number, or <= 0 refuses (`qty_unknown` / `qty_lookup_failed` / `qty_zero`). Raw stock is never pushed.
- **eBay route:** `create_item` -> `create_offer` -> `publish`, in that order, through the guarded `callManageListing` with `checkBundleCreateEbayAction` (only those three actions). Listing title / description / pictures / category / aspects come from the pack shell row (missing title, picture, or `ebay_category_id` refuses). Price = the draft's `pack_price`; qty = channel qty. A failed step stops the chain, logs a `failed` act row, moves the decision to `failed`, and feeds the kill-switch streak. Nothing is rolled back (an unpublished inventory item / offer can be left on eBay; fix by hand).
- **Lever:** `new_bundle` on the act row, the decision (preview now writes `new_bundle` for a `new_pack` decision; confirm also sets it on an older decision before approving), and `metrics_after`. `new_bundle` is not a plan 07 experiment lever, so a create opens no experiment and names no window.
- **Act type / seatbelts:** `ebay_bundle_create` (its own family). Runs only when `brain_settings.act_type_enabled.ebay_bundle_create = true` and `daily_caps.ebay_bundle_create` is set; until then the mode refuses `act_type_disabled` / `daily_cap_unconfigured` (no hard-coded cap). Act row `lever` / `before_text` / `after_text` need `20270201_brain_act_log_text.sql`.
- **Not done here:** deploy, invoke, live smoke (gated phases 10-11).

## Not this plan

- Ending, withdrawing, or deleting a listing. A new listing has no automatic undo. Undo is not "end it."
- Repricing the locked 2-packs (Cat Ear KK-0017B $24.99, Fuzzy KK-0016B $24.99, Yogurt KK-0059B $19.99).
- Expanding Mix & match.
- Storewide markdowns (`set_listing_markdown` is out).
- Price floors and ad rates (plan 16), except the bundle math reads the same fee and label inputs.
- A new edge function, or edits to `ebay-manage-listing` / pulse sensors / `brain-ebay-pulse`.
- Amazon bundles.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **07** and **09** Done. Decision log from plan 05 (already Done). Phase 1 stops otherwise. |
| Existing packs | KK-0016B, KK-0017B, and KK-0059B stay as shipped. Do not relist them from this plan. |
| Groups | Beanies and Charms buy-2 stay. Mix & match is not expanded (`DISCOUNTS-AUDIT.md`). |
| Math bar for a NEW candidate | Soft ~$2 profit per sale after fees, ads, one outbound label, and landed CPI, and the bundle must beat two singles that each pay a label. The ~$4 figures in `MATH.md` stay the history of the three shipped prices. |
| Qty | Channel qty comes from `get_channel_sync_available_qty` / `virtualBundleChannelQty.ts`. Lookup error or null => refuse. Never push raw `stock`. Bundle rules: `inventory_bundle_rules.rule_type = 'virtual_bundle'`. Sum candidates by `product_id` (view has no `code` column). |
| Create path | Existing actions only: `create_item`, `create_offer`, `publish`, and for discounts `get_volume_discount` / `update_volume_discount` / `create_volume_discount`. |
| Approve | Preview writes a bell row. Confirm is a second click. One lever per SKU (plan 07). |
| new_bundle | A create writes a decision with lever `new_bundle`. A discount tune writes a token that `canonicalLever` maps to `bundle` (e.g. `bundle` / `bundle_discount`) and an experiment whose days come only from `windowFor('bundle')`. |
| Undo | Discount tune: restore the previous percent via `update_volume_discount`. Create: explicit no undo. Do not call `withdraw` or `delete_item`. |
| Do-not-list | A bundle that contains a do-not-list product is refused. Fail closed unless `ebay_do_not_list === false`. On lookup error refuse (never treat `loadEbayDoNotListProductIds` empty-on-error as clear). |
| Seatbelts | `brain_settings` from plan 09. Unreadable => refuse. Do not hard-code `DAILY_CAP = 10`. |
| Schedule | No new cron. Detection runs when Justin opens the draft. Class: **light** (deterministic math). |
| Function cap | Do not add a function. Extend `brain-safe-act`. |

## Constraints

- Depends are hard: plans **07** and **09** Status must start with `Done`. Require live `_shared/brainLog.ts`, `brain_experiments`, and `brain_settings` — do not recreate them.
- `ebay-manage-listing` has no preview flag. Preview is Brain-side. Workers never invoke confirm.
- Virtual bundle parents already on eBay must keep derived qty. This plan does not set a 2-pack qty from the shell's own stock.
- Bell theme `bundle_draft` is inserted by `brain-safe-act` (service role). Do not reuse `stock_sync`.
- Theme wiring only: add `bundle_draft` to `PulseItem["theme"]` in `brainPulseUtils.ts` **and** `THEME_LEVERS.bundle_draft` in `brainLogCore.ts`. Do not edit `brainPulseSensors.ts` or `brain-ebay-pulse`. Do not edit `pages/admin/brain.html` (plan 10).

## Open owner questions

| Question | Default if you shrug |
|---|---|
| What bar must a new bundle clear? | Soft ~$2 a sale after fees, ads, one label, and landed CPI, and it must beat two singles on separate labels. Do not reopen $24.99 / $19.99. |
| Expand Mix & match? | No. |
| What is the default live smoke? | One buy-2 percent change on an existing Beanies or Charms group, with undo. A brand-new listing waits for a separate owner pick and has no auto-undo. |

## Shared files

Touches `supabase/functions/brain-safe-act/index.ts` (phases 6–7, solo), `js/shared/adminNav.js` (phase 8 — `BELL_THEME_PAGES.bundle_draft` + Confirm/Undo for that theme only), `brainPulseUtils.ts` (`PulseItem` theme union), and `brainLogCore.ts` (`THEME_LEVERS`). Calls `ebay-manage-listing` and does not edit it. Does not edit `ebay-manage-ads`, `brainPulseSensors.ts`, `brain-ebay-pulse`, or `pages/admin/brain.html`. Do not run beside plan 14 or plan 16 (same act function / bell file), or beside plan 10 while `adminNav.js` is Active.

## Parallel chats

```text
OK:   after phase 2, phase 3 (SQL) beside phase 4 (math file)
NOT:  phases 6-8 beside anything; this plan beside 14 or 16
```

Safe beside plan 13 (except when `adminNav.js` is Active elsewhere).

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/15-bundles-engine-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- Theme `bundle_draft`: add to `PulseItem["theme"]` in `brainPulseUtils.ts` and `THEME_LEVERS.bundle_draft` → `bundle` in `brainLogCore.ts`. Phase 8 adds `BELL_THEME_PAGES.bundle_draft` in `adminNav.js` (this plan owns that key; do not run beside plan 10).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing. Never treat `loadEbayDoNotListProductIds` empty-on-error as clearance.
- Solo locks for this plan: `brain-safe-act`, `js/shared/adminNav.js`, `brainPulseUtils.ts`, `brainLogCore.ts`. Do **not** edit `brain-ebay-pulse` or `brainPulseSensors.ts` in this plan.
- A preview that finds nothing writes zero rows (or a clear refuse reason) — never a silent marketplace call.
- Reserved migration prefix `20270202`. Phase 1 confirms no file already uses it. A second file uses a letter suffix.
- Bundle rules are `inventory_bundle_rules.rule_type = 'virtual_bundle'`. Sum qty from `v_inventory_channel_sync_candidates` by `product_id` and from `virtualBundleChannelQty.ts`. Lookup null or error refuses. Never push raw `stock`.
- Discount experiments use `canonicalLever` → `bundle` and `windowFor('bundle')` only. Do not hardcode 14 or 21.
- Create has no auto-undo. Do not withdraw or delete to undo.

## How to execute

1. Wait until plans **07** and **09** are `Done`. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 15-bundles-engine"`. Smojo verifies 07+09 are `Done` and no conflicting `brain-safe-act` / `adminNav.js` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/bundles-engine phase N` (one phase per chat; parallel prep chats update `PHASES.md` via `mark-phase.ps1`).
4. **Auto-run-gated:** off. Smojo stops at gated phases 10–11 for Justin's go in that chat (standing go does not cover a live write). After go, run the local CLI in the PROMPTS block — never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#15-bundles-engine`](../INSPIRATION.md#15-bundles-engine). Sources: [`../inspiration/`](../inspiration/).
