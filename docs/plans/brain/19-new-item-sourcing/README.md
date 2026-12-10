# KK Brain — new-item sourcing

**Goal:** A trial-SKU shortlist Justin fills by hand: demand note, source comparison, landed math, hard nos, and channel fit, sized to the ~$50 / 2–4 SKU slot inside a parcel proposal.

**Done when:** The slot helper refuses a shortlist over $50 or over 4 SKUs; the ban-risk policy is in `docs/ops/brain-research-ban-risk.md`; `docs/ops/brain-trial-sourcing.md` is linked; one dry-run candidate is saved and then rejected with a `brain_decisions` row whose lever is `supplier`; Baestao MCP stays off. Every earlier PHASES row is Done.

**Status:** Done (2026-12-09)

**Auto-chain:** off

**Gated phases:** 9, 10, 11

**Auto-run-gated:** on

Gated work is internal only: apply the trial table, redeploy `brain-ebay-pulse` (no new function), then one fictional `is_test` preview → save → reject. Trial modes do no outbound HTTP. No marketplace write, no spend, no customer email or push, no push to `main`. Smojo runs phases 9–11 under owner standing go (2026-12-07) via the local CLI in each PROMPTS block.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · endgame [`../ENDGAME.md`](../ENDGAME.md) · future [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · decisions [`../05-decision-log/`](../05-decision-log/) · settings [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · parcel [`../13-restock-parcel/`](../13-restock-parcel/) · site [`../17-site-pod/`](../17-site-pod/) · parcel math [`../../../../js/admin/parcelImports/utils/parcelPlanMath.js`](../../../../js/admin/parcelImports/utils/parcelPlanMath.js) · runbook [`brain-trial-sourcing.md`](../../../ops/brain-trial-sourcing.md)

## Why

FUTURE parks trial SKUs until a parcel generator exists (plan 13, Done) and the site pod can say whether a niche item stays off marketplaces (plan 17). Sourcing is heavy if it becomes open-ended research. This plan keeps the heavy part as a written policy and makes the button path deterministic: Justin pastes quotes; the Brain does the landed math and the hard-no checks.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Promote only named plans 13 and 17. Phase 6 said "brainLog if present" and "kill switch if present". | Hard-stop unless **05, 09, 13, and 17** are `Done` and `brainLog.ts`, `brain_settings`, `brain-ebay-pulse`, `brain.html`, and `parcelPlanMath.js` exist. Missing log or settings is Blocked, not a soft skip. |
| Decision lever `trial_sku` is not in `LEVER_ALIASES`. `canonicalLever("trial_sku")` is null. | Decision lever token is `supplier` (`canonicalLever` → `supplier`). `windowFor("supplier")` is null, so this plan opens no experiment and hardcodes no 14 or 21. |
| Do-not-list lock said those codes never become trial SKUs, which fights the site-only rule. The live helper `loadEbayDoNotListProductIds` returns an empty set on error. | eBay shortlist only when a direct `products` read has `ebay_do_not_list === false`. Error, null, or a name/code match is site-only, never eBay. Do not call that helper. |
| Landed math said `chargedKg = rawGrams * volumeFactor` and omitted FX and the minimum kg. | Match `parcelPlanMath.js`: `chargedKg = rawGrams * volumeFactor / 1000`, ship uses `max(chargedKg, 0.5)`, fallbacks 300 CNY, 55 CNY/kg, 1.25, FX 7.21. |
| Shared-files listed pulse and `brain.html`. Execution-locks also listed `brain-safe-act`, sensors, `amazonAuthUtils.ts`, and `adminNav.js`, which this plan does not edit. | Solo locks are only `brain-ebay-pulse/index.ts` and `pages/admin/brain.html`. |
| Gated prompts said "Run by Auto" and pasted cron plus generic preview/send/store CLI. Close used `-Chain`. | Phase 9 is SQL only. Phase 10 is deploy + `--unauth-check`. Phase 11 invokes `trial_preview` / `trial_save` / `trial_reject` via `--body`. Close marks Done without `-Chain`. |
| Smojo slug was `complete plan brain/new-item-sourcing`. | `"complete plan 19-new-item-sourcing"`. |

## Not this plan

- Placing a supplier order or paying anyone. Plan 13's output is also a proposal. Spend per parcel stays a human act outside both plans.
- Calling Apify, 1688, Alibaba, AliExpress, eBay, Amazon, or TikTok.
- Enabling a Baestao MCP. The repo has a file parser (`js/admin/parcelImports/parser/baestaoParser.js`), not an MCP.
- Using `import-from-1688` (it rewrites a title and image URLs the client already pasted, via OpenAI). No search, and no call from this plan.
- Scraping eBay pages. Ban risk is the first fear (CHANNELS).
- Editing `parcelPlanMath.js` (plan 13 owns that formula) or `brainExperimentCore.ts` (plan 07 owns `canonicalLever` / `windowFor`).
- A new notification theme. No `THEME_LEVERS` edit. No `adminNav.js` edit.
- Ending a listing.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Depends | Plans **05, 09, 13, and 17** Status starts with `Done`. `_shared/brainLog.ts`, `brain_settings`, `brain-ebay-pulse/index.ts`, `pages/admin/brain.html`, and `parcelPlanMath.js` exist. Phase 1 leaves **Not started** otherwise. Plan 17 is not Done yet, so promote waits. |
| Slot | About $50 and 2–4 trial SKUs inside the parcel proposal (FISCAL, FUTURE). Over cap is a refusal. |
| Source default | Baestao consolidation is the default. Direct 1688 / Alibaba / AliExpress / other agents win only when pasted landed math is better. |
| Landed math | Unit CNY + seller freight + inbound + US label + fees + ads, compared with the ~$2 bar or a bundle path. Inbound matches Parcel Planner: `chargedKg = (rawGrams * volumeFactor) / 1000`, `shipCny = fixedCny + perKgCny * max(chargedKg, 0.5)`, fallbacks `fixedCny` 300, `perKgCny` 55, `volumeFactor` 1.25, `fxRate` 7.21. Cite `parcelPlanMath.js`. Reimplement in a pure module. Do not import the browser file. |
| Hard nos | Branded / IP refused unless the paste says the marketplace clearly allows it. Liquids and electronics are flagged, not auto-killed; they stay `proposed` until Justin shortlists. |
| Channel fit | Marketplaces = broad. Site may stay niche. eBay shortlist only when a direct products read returned `ebay_do_not_list === false`. Null, missing, lookup error, or a do-not-list name/code match is site-only and never an eBay shortlist. Never treat `loadEbayDoNotListProductIds` empty-on-error as clear. Do not call that helper (or `isEbayDoNotListProduct` / `isEbayDoNotListProductCode`, which fail open the same way). |
| Host | Modes on existing `brain-ebay-pulse` (`trial_preview`, `trial_save`, `trial_reject`), branched **before** `runAllSensors`. Keep `preview`, `send`, `store`, `score`, `evaluate`, `heartbeat`, `chat`, `support`, and `restock`. Redeploy only. Zero new functions. |
| Writes | `trial_save` writes a candidate and `insertDecision` status `proposed` only, lever `supplier`, `usage_class` light. `trial_reject` sets candidate status `rejected`, keeps the row, and may move the decision only `proposed` → `dismissed`. No DELETE. No `brain_experiments` row (`windowFor("supplier")` is null). |
| Kill switch | `trial_save` refuses unless `brain_settings` was read and `acts_enabled === true`. Unreadable settings fail closed. Preview still writes zero rows. |
| Usage | Button math is light. Open-ended research is heavy and is not scheduled. |
| Baestao MCP | Parked. Phase 1 writes the evaluation. Default is do not enable. |
| Research | `docs/ops/brain-research-ban-risk.md`: official APIs, first-party data, and tools already run. No eBay-page scrape without a written risk accept. No Apify actor is approved by this plan. |
| RLS | `brain_trial_candidates` copies act-log RLS (admin read, service role all, revoke anon, authenticated SELECT only). Browser writes go through the pulse modes, not a direct insert. |

## Constraints

- `brain-ebay-pulse` and `pages/admin/brain.html` are shared. Phase 6 stops if pulse has uncommitted edits from another plan. Do not run those phases beside another Active editor of the same file.
- Do-not-list codes in DO-NOT-LIST today: KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033. Phase 1 re-reads the doc and the `products.ebay_do_not_list` column. The column wins. The doc list is not clearance.
- Reserved migration prefix `20270206`. Plan 18 owns `20270205`. Neighbors: 14 = `20270201`, 15 = `20270202`, 16 = `20270203`, 17 = `20270204`. A second file uses a letter suffix.
- Smoke rows set `is_test` true. The dry run ends candidate status `rejected`.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Allow Baestao MCP? | No. Evaluation only. Stays parked. |
| Approve the Apify 1688 image-search actor or the eBay sold-listings actor? | Neither. Justin pastes quotes. eBay page scrape stays off. |
| Who finds supplier alternatives? | Justin, via the button. No scheduled crawl. |

## Shared files

Edits `supabase/functions/brain-ebay-pulse/index.ts` (trial modes only, before `runAllSensors`) and `pages/admin/brain.html` (one sourcing section). New files: `supabase/functions/_shared/brainTrialMath.ts`, `brainTrialPolicy.ts`, `brainTrialSlot.ts`, `js/admin/brainSourcing.js`, `supabase/migrations/20270206_brain_trial_candidates.sql`, `docs/ops/brain-research-ban-risk.md`, `docs/ops/brain-trial-sourcing.md`. Does **not** touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `brainExperimentCore.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `ebay-manage-listing`, `ebay-manage-ads`, or `parcelPlanMath.js`.

## Parallel chats

```text
OK:   phases 2, 3, and 4 together (policy doc, math module, migration file)
NOT:  phase 6 beside any other edit of brain-ebay-pulse
NOT:  phase 7 beside any other edit of brain.html
solo: 1, 6, 9, 10, 11, 13
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** on. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/19-new-item-sourcing-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero Deno, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. Pulse edits are proved by a self-test that reads source, checks the new branch, and rejects `node:` imports. It does not import `brain-ebay-pulse/index.ts`.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`.
- Deploy is `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. Unauthenticated POST is `node scripts/supabase/invoke-brain-pulse.mjs --fn brain-ebay-pulse --unauth-check` (expect 401).
- `insertDecision` only with status `proposed` or `approved`. This plan inserts `proposed`. Reject may transition only `proposed` → `dismissed`. No self-transition. Do not DELETE `brain_decisions`.
- Lever token is `supplier`. Days are not stored. `windowFor("supplier")` is null. Do not hardcode 14 or 21. Do not add a `trial_sku` alias.
- No new `brain_notifications` theme. Do not edit `THEME_LEVERS` or `BELL_THEME_PAGES`.
- Smoke rows set `is_test` true.
- Fail closed for eBay unless `ebay_do_not_list === false` on a successful direct read. Never treat an empty do-not-list helper result as clear. Never auto-end a listing.
- Trial modes branch before `runAllSensors` and perform no outbound HTTP. Keep the existing modes listed above.
- Solo locks for this plan: `brain-ebay-pulse/index.ts`, `pages/admin/brain.html`.
- A preview that finds nothing, and a refused save, write zero rows.
- Reserved migration prefix `20270206`. Phase 1 confirms no file already uses it.
- No payment, no 1688/Alibaba/AliExpress/Apify call, no Baestao login. The dry smoke ends status `rejected`.

## How to execute

1. Wait until plans **05, 09, 13, and 17** are `Done` and the files in Decisions exist. Leave **Auto-chain:** off until promote. Plan 17 is still Not started, so this plan stays Not started until that changes.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 19-new-item-sourcing"`. Smojo verifies 05+09+13+17 are `Done` and no conflicting pulse or `brain.html` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** on`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/new-item-sourcing phase N` (one phase per chat).
4. **Auto-run-gated:** on. Phases 9–11 run under owner standing go 2026-12-07. Smojo uses the local CLI in that PROMPTS block. Standing go does not cover marketplace writes, spend, customer email or push, or push to `main` — this plan does none of those.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. Mark phase 13 Done **without** `-Chain`.

## Phase 1 findings (2026-12-09)

| Check | Finding |
|---|---|
| Depends | 05 Done (2026-12-07), 09 Done (2026-12-07), 13 Done (2026-12-08), 17 Done (2026-12-09). `_shared/brainLog.ts`, `brain_settings` (`20261222_brain_settings.sql`), `brain-ebay-pulse/index.ts`, `pages/admin/brain.html`, and `parcelPlanMath.js` all exist. Promoted: Active on this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap. Auto-chain on, Auto-run-gated on. |
| Do-not-list (doc) | DO-NOT-LIST.md codes: KK-0025, KK-0033, KK-0034, KK-0034B, KK-0054. KK-0067 (elephant) and KK-0069 (koi) are named there as safe and active, not banned. |
| Do-not-list (live column) | Read-only query 2026-12-09: `products.ebay_do_not_list = true` for KK-0025, KK-0033, KK-0034, KK-0034B, KK-0054 (5 rows). 79 rows are `false`, 0 are null, 84 total. The column and the doc agree. The column wins on any future drift. |
| Fail-open helpers | `_shared/ebayDoNotList.ts`: `loadEbayDoNotListProductIds` returns an empty `Set` on a lookup error. `isEbayDoNotListProduct` (built on it) and `isEbayDoNotListProductCode` return `false` on error. All three fail open, so this plan never calls them. |
| Landed math | `parcelPlanMath.js`: `FALLBACK_MODEL = { fixedCny: 300, perKgCny: 55, volumeFactor: 1.25, fxRate: 7.21 }`, `MIN_CHARGED_KG = 0.5`, `chargedKg = (rawG * m.volumeFactor) / 1000`, `shipCny = fixedCny + perKgCny * Math.max(chargedKg, MIN_CHARGED_KG)`. |
| import-from-1688 | Paste-in only: it takes a client-supplied title and image URLs and translates them with GPT-4o vision. It does no search. Out of scope here. |
| Baestao | The repo has `js/admin/parcelImports/parser/baestaoParser.js`, an HTML-table .xls file parser. There is no Baestao MCP or API client. |
| Lever | `brainExperimentCore.ts`: `LEVER_ALIASES.supplier = "supplier"`, so `canonicalLever("supplier")` is `supplier`. `windowFor("supplier")` is null (supplier has no window and never goes active). `trial_sku` is not an alias. |
| Migration prefix | `20270206` is free. `20270205` is used by plan 18 (`20270205_brain_advisor_digests.sql`). |

## Baestao MCP evaluation

**Decision: parked. Do not enable.**

- **Need:** Trial sourcing needs pasted quotes and landed math. It does not need live agent access. The parser already reads Baestao exports offline.
- **Risk:** An MCP would hold a Baestao login and could place or pay for orders. Spend is a human act that stays outside this plan. It would also add outbound HTTP, and trial modes promise none.
- **Usage:** Agent-driven browsing of a supplier is heavy research, which this plan does not schedule.
- **Revisit:** Only after a written owner risk accept, scoped read-only (no order or pay tools), as a separate plan.

## Phase 11 note (2026-12-09): auth for admin-only trial modes

- The admin-only trial modes (`trial_preview`, `trial_save`, `trial_reject`) refuse cron by design (403 `trial_requires_admin`). The `.env` `SUPABASE_SERVICE_ROLE_KEY` is the legacy JWT and does not match the key the deployed function expects, so it gets 401. Phase 11 was run by Justin in the admin UI (signed in as admin) instead.
- Follow-up for Justin (not a blocker): update the local `.env` service key to the current one, or add an admin-JWT path to `invoke-brain-pulse.mjs`. The uncommitted `--service-key` flag in `invoke-brain-pulse.mjs` was reverted because it cannot work with the legacy key.
## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#19-new-item-sourcing](../INSPIRATION.md#19-new-item-sourcing). Sources: [../inspiration/](../inspiration/).
