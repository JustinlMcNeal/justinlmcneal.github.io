# KK Brain — bundles engine

**Goal:** Find bundle and buy-2 changes where the profit math clears, draft them, and push only after Justin confirms, using the tools that already shipped the first 2-packs.

**Done when:** One confirmed bundle act is live on one listing or one existing buy-2 group, logged as `new_bundle` or a discount experiment, with undo where the act has one. Do-not-list was respected. No listing was ended. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 10, 11
**Auto-run-gated:** off

Phase 11 pushes one live bundle or discount. Standing go does not cover that write.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../../ebay/01-bundles/README.md`](../../ebay/01-bundles/README.md) · [`../../ebay/01-bundles/MATH.md`](../../ebay/01-bundles/MATH.md) · [`../../ebay/01-bundles/DISCOUNTS-AUDIT.md`](../../ebay/01-bundles/DISCOUNTS-AUDIT.md) · [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · [`../07-learning-loop/`](../07-learning-loop/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/)

## Why

Dedicated 2-packs and the Beanies / Charms buy-2 groups already exist. This plan looks for the next candidate, checks the landed math, and asks before it creates a listing or edits a discount.

## Not this plan

- Ending, withdrawing, or deleting a listing. A new listing has no automatic undo. Undo is not "end it."
- Repricing the locked 2-packs (Cat Ear KK-0017B $24.99, Fuzzy KK-0016B $24.99, Yogurt KK-0059B $19.99).
- Expanding Mix & match.
- Storewide markdowns (`set_listing_markdown` is out).
- Price floors and ad rates (plan 16), except the bundle math reads the same fee and label inputs.
- A new edge function, or edits to `ebay-manage-listing` / the pulse files.
- Amazon bundles.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 07 and 09 Done. Decision log from plan 05. |
| Existing packs | KK-0016B, KK-0017B, and KK-0059B stay as shipped. Do not relist them from this plan. |
| Groups | Beanies and Charms buy-2 stay. Mix & match is not expanded (`DISCOUNTS-AUDIT.md`). |
| Math bar for a NEW candidate | Soft ~$2 profit per sale after fees, ads, one outbound label, and landed CPI, and the bundle must beat two singles that each pay a label. The ~$4 figures in `MATH.md` stay the history of the three shipped prices. |
| Qty | Channel qty comes from `get_channel_sync_available_qty` / `virtualBundleChannelQty.ts`. Lookup error or null => refuse. Never push raw `stock`. |
| Create path | Existing actions only: `create_item`, `create_offer`, `publish`, and for discounts `get_volume_discount` / `update_volume_discount` / `create_volume_discount`. |
| Approve | Preview writes a bell row. Confirm is a second click. One lever per SKU (plan 07). |
| new_bundle | A create writes a decision with lever `new_bundle`. A discount tune writes lever `bundle` via canonicalLever and an experiment whose days come only from `windowFor('bundle')`. |
| Undo | Discount tune: restore the previous percent via `update_volume_discount`. Create: explicit no undo. Do not call `withdraw` or `delete_item`. |
| Do-not-list | A bundle that contains a do-not-list product is refused. Fail closed on lookup error. |
| Seatbelts | `brain_settings` from plan 09. Unreadable => refuse. Do not hard-code `DAILY_CAP = 10`. |
| Schedule | No new cron. Detection runs when Justin opens the draft. Class: **light** (deterministic math). |
| Function cap | Do not add a function. Extend `brain-safe-act`. |

## Constraints

- `ebay-manage-listing` has no preview flag. Preview is Brain-side. Workers never invoke confirm.
- Virtual bundle parents already on eBay must keep derived qty. This plan does not set a 2-pack qty from the shell's own stock.
- `brain_experiments`, `brain_settings`, and `brainLog.ts` were absent on 2026-12-05. Use them when they exist. If they are missing when a wiring phase runs, stop Blocked. Do not create them here.
- Bell theme `bundle_draft` is inserted by `brain-safe-act`. Do not use `stock_sync`.
- Do not edit `brainPulseSensors.ts` or `brain-ebay-pulse` (plan 13) or `pages/admin/brain.html` (plan 10).

## Open owner questions

| Question | Default if you shrug |
|---|---|
| What bar must a new bundle clear? | Soft ~$2 a sale after fees, ads, one label, and landed CPI, and it must beat two singles on separate labels. Do not reopen $24.99 / $19.99. |
| Expand Mix & match? | No. |
| What is the default live smoke? | One buy-2 percent change on an existing Beanies or Charms group, with undo. A brand-new listing waits for a separate owner pick and has no auto-undo. |

## Shared files

Touches `supabase/functions/brain-safe-act/index.ts` (phases 6 and 7, solo) and `js/shared/adminNav.js` (phase 8, solo). Calls `ebay-manage-listing` and does not edit it. Does not edit `ebay-manage-ads` or the pulse files. Do not run beside plan 14 or plan 16.

## Parallel chats

```text
OK:   after phase 2, phase 3 (SQL) beside phase 4 (math file)
NOT:  phases 6-8 beside anything; this plan beside 14 or 16
```

Safe beside plan 13.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/15-bundles-engine-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270202`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Bundle rules are `inventory_bundle_rules.rule_type = 'virtual_bundle'`. Sum qty from `v_inventory_channel_sync_candidates` by `product_id` (that view has no `products.code` column) and from `virtualBundleChannelQty.ts`. Lookup null or error refuses. Never push raw `stock`.
- Discount experiments use canonicalLever `bundle` and `windowFor('bundle')` only. Do not copy 14 or 21 into this plan.
- Theme `bundle_draft` goes on `PulseItem["theme"]` and `THEME_LEVERS`. This plan edits `adminNav.js`: add the bell page in that solo phase.
- Create has no auto-undo. Do not withdraw or delete to undo. Reserved migration prefix `20270202`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/bundles-engine`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#15-bundles-engine](../INSPIRATION.md#15-bundles-engine). Sources: [../inspiration/](../inspiration/).
