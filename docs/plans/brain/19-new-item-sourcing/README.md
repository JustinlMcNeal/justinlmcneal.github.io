# KK Brain — new-item sourcing

**Goal:** A trial-SKU shortlist Justin fills by hand: demand note, source comparison, landed math, hard nos, and channel fit, sized to the ~$50 / 2–4 SKU slot inside a parcel proposal.

**Done when:** One dry-run candidate is saved and rejected with a decision-log row, the slot helper refuses a shortlist over $50 or over 4 SKUs, the ban-risk policy is in `docs/ops/brain-research-ban-risk.md`, and Baestao MCP stays off.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 9, 10, 11
**Auto-run-gated:** on

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · endgame [`../ENDGAME.md`](../ENDGAME.md) · future [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · parcel math [`../../../../js/admin/parcelImports/utils/parcelPlanMath.js`](../../../../js/admin/parcelImports/utils/parcelPlanMath.js)

## Why

FUTURE parks trial SKUs until a parcel generator exists (plan 13) and the site pod can say whether a niche item stays off marketplaces (plan 17). Sourcing is heavy if it becomes open-ended research. This plan keeps the heavy part as a written policy and makes the button path deterministic: Justin pastes quotes; the Brain does the landed math and the hard-no checks.

## Not this plan

- Placing a supplier order or paying anyone. Plan 13's output is also a proposal. Spend per parcel stays a human act outside both plans.
- Calling Apify, 1688, Alibaba, AliExpress, eBay, Amazon, or TikTok.
- Enabling a Baestao MCP. The repo has a file parser (`js/admin/parcelImports/parser/baestaoParser.js`), not an MCP.
- Using `import-from-1688` (it rewrites a title and image URLs the client already pasted, via OpenAI). No search, and no call from this plan.
- Scraping eBay pages. Ban risk is the first fear (CHANNELS).
- Editing `parcelPlanMath.js` (plan 13 owns that formula).

## Decisions / Locked

| Topic | Decision |
|---|---|
| Slot | About $50 and 2–4 trial SKUs inside the parcel proposal (FISCAL, FUTURE). |
| Source default | Baestao consolidation is the default. Direct 1688 / Alibaba / AliExpress / other agents win only when pasted landed math is better. |
| Landed math | Unit CNY + seller freight + inbound by weight and volume weight + US label + fees + ads, compared with the ~$2 bar or a bundle path. Inbound formula matches Parcel Planner: `fixedCny + perKgCny * chargedKg`, `chargedKg = rawGrams * volumeFactor`, fallbacks 300 CNY, 55 CNY/kg, 1.25x. Cite `parcelPlanMath.js`. Reimplement in a Deno module; do not import the browser file. |
| Hard nos | Branded / IP refused unless the paste says the marketplace clearly allows it. Liquids and electronics are flagged, not auto-killed; they stay `proposed` until Justin shortlists. |
| Channel fit | Marketplaces = broad. Site may stay niche. A name that matches a do-not-list product is site-only and never shortlisted for eBay. |
| Host | Modes on existing `brain-ebay-pulse` (`trial_preview`, `trial_save`, `trial_reject`). Redeploy only. Zero new functions (100-function cap). |
| Writes | Every save writes a decision row (plan 05, lever `trial_sku`). Kill switch fail closed (plan 09) before a shortlist save. |
| Usage | Button math is light. Open-ended research is heavy and is not scheduled. |
| Baestao MCP | Parked. Phase 1 writes the evaluation. Default is do not enable (ENDGAME open decision). |
| Research | `docs/ops/brain-research-ban-risk.md`: official APIs, first-party data, and tools already run. No eBay-page scrape without a written risk accept. No Apify actor is approved by this plan. |

## Constraints

- Depends on 13 and 17 Done before promote.
- `brain-ebay-pulse` is shared. Stop if the file has uncommitted edits from another plan.
- Plan 18 does not edit `brain.html`. This plan may add one sourcing section there because 17 is already Done.
- New table `brain_trial_candidates` copies act-log RLS (admin read, service role all, revoke anon, authenticated SELECT only). Browser writes go through the pulse modes, not a direct insert.
- Do-not-list codes today (DO-NOT-LIST): KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033. Phase 1 re-reads the table.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Allow Baestao MCP? | No. Evaluation only. Stays parked. |
| Approve the Apify 1688 image-search actor or the eBay sold-listings actor? | Neither. Justin pastes quotes. eBay page scrape stays off. |
| Who finds supplier alternatives? | Justin, via the button. No scheduled crawl. |

## Shared files

Touches `supabase/functions/brain-ebay-pulse/index.ts` (new modes only) and `pages/admin/brain.html` (one sourcing section). Does not touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, `ebay-manage-ads`, or `parcelPlanMath.js`.

## Parallel chats

```text
OK:   phases 2, 3, and 4 together (policy doc, math module, migration file)
NOT:  phase 6 beside any other edit of brain-ebay-pulse. solo stays alone.
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/19-new-item-sourcing-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270206`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- No payment, no 1688/Alibaba/AliExpress/Apify call, no Baestao login. The dry smoke ends status `rejected`.
- Hard nos (brand, IP, liquids, electronics limits) fail closed. Do-not-list codes never become trial SKUs.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/new-item-sourcing`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. Gated phases run under **Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI in that PROMPTS block. No marketplace write, no spend, no customer email or push, and no push to main.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#19-new-item-sourcing](../INSPIRATION.md#19-new-item-sourcing). Sources: [../inspiration/](../inspiration/).
