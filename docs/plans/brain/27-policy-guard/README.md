# KK Brain — policy guard

**Goal:** Run one policy check before any Brain write or draft. Rules live in a table. A hit is understood and corrected for that SKU. It never flips the global kill switch.

**Done when:** `brain_policy_rules` is live with admin-only read; `_shared/brainPolicy.ts` fails closed when the table or the do-not-list lookup errors; `brain-safe-act` and the pulse insert path call it; theme `policy_warning` is on `PulseItem` and `THEME_LEVERS`; a phone paste form creates one `policy_warning` bell; a gated official read either stores one compliance summary or records `NO_TOKEN_HELPER`; `acts_enabled` stays untouched by a warning; a runbook says what Justin does on the phone.

**Status:** Done (2026-12-10)

**Auto-chain:** off

**Gated phases:** 11, 12, 13

**Auto-run-gated:** off

Phase 11 applies SQL and deploys. Phase 12 sends one paste through the live admin function. Phase 13 may call eBay `GET /sell/compliance/v1/listing_violation_summary`. Standing go does not cover that marketplace read. Smojo stops at 11, 12, and 13 for owner go in that chat.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · runbook [`RUNBOOK.md`](RUNBOOK.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · events [`../01-foundation/ARCHITECTURE.md`](../01-foundation/ARCHITECTURE.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · helper [`../../../supabase/functions/_shared/ebayDoNotList.ts`](../../../supabase/functions/_shared/ebayDoNotList.ts) · compliance notes [`../../../docs/ebayAPI/ebayAPI_001.md`](../../../docs/ebayAPI/ebayAPI_001.md)

## Phase 1 findings

Checked 2026-12-10 (phase 1, Smojo).

- Depends: plan 05 Done (2026-12-07), 09 Done (2026-12-07), 10 Done (2026-12-08). `_shared/brainLog.ts` and `pages/admin/brain.html` exist; `brain_settings` is in `20261222_brain_settings.sql`.
- Fail-open helper: `loadEbayDoNotListProductIds` returns an empty set on error, and `isEbayDoNotListProductCode` returns false on error (`_shared/ebayDoNotList.ts`). Left unchanged; new call sites use `brainPolicy.ts`.
- `brain-safe-act` is admin JWT (`requireAdminJson`) and does not accept `x-cron-secret`.
- `policy_warning` in ARCHITECTURE: understand and correct; no blanket write freeze.
- Official GETs (ebayAPI_001): `/sell/compliance/v1/listing_violation_summary` and `/sell/analytics/v1/seller_standards_profile`.
- `supabase/functions/ebay-compliance-check` is absent. Function entry count (dirs with `index.ts`, excluding `_shared`): 101.
- No `supabase/migrations/20270214*` file exists. Prefix `20270214` is free.
- Token note: `getAccessToken` reads `marketplace_tokens`; its refresh scopes do not list `sell.analytics.readonly`, so phase 13 may get a scope error on `seller_standards_profile`. Phase 10/13 must treat that as a recorded result, not a reason to add scopes.

TOKEN_HELPER: supabase/functions/_shared/ebayUtils.ts

## Phase 11 apply and deploy

Run 2026-12-10 (phase 11, Smojo, owner standing infra go 2026-12-09).

- Applied `20270214_brain_policy_rules.sql` and `20270214b_brain_policy_category_seed.sql` via `brain-exec-sql.mjs`.
- `--audit-rls brain_policy_rules`: RLS_AUDIT_PASSED.
- Deployed `brain-safe-act` and `brain-ebay-pulse` (`--no-verify-jwt`).
- `PASS: unauthenticated POST brain-safe-act -> 401`
- `PASS: unauthenticated POST brain-ebay-pulse -> 401`
- Function entry count still 101; no `supabase/config.toml` change. No paste, no `policy_ingest`, no eBay call, `acts_enabled` untouched.

## Phase 11 evidence

Applied 2026-12-10 (phase 11, Smojo, owner go 01:04 ET).

- Applied `20270214_brain_policy_rules.sql` and `20270214b_brain_policy_category_seed.sql` via brain-exec-sql.mjs.
- `--audit-rls brain_policy_rules`: RLS_AUDIT_PASSED (admin SELECT + service role all; anon denied; authenticated SELECT-only).
- Deployed `brain-safe-act` (one 409 concurrent-deploy retry) and `brain-ebay-pulse`.
- PASS: unauthenticated POST brain-safe-act -> 401
- PASS: unauthenticated POST brain-ebay-pulse -> 401
- Function entry count still 101; no config.toml change. No paste, no policy_ingest, no eBay call, acts_enabled untouched, no push.

## Why

`policy_warning` in ARCHITECTURE means understand and correct, not a blanket write freeze. Today `loadEbayDoNotListProductIds` returns an empty set on error, and `isEbayDoNotListProductCode` returns false on error. Either result clears the block. There is no rules table. Docs list `GET /sell/compliance/v1/listing_violation_summary` and `GET /sell/analytics/v1/seller_standards_profile`. `ebay-compliance-check` is not in `supabase/functions` and this plan does not add it.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| Backorder was "call `siteBackorderGuard` if the file exists, else the column, else a site note." | Plan 17 owns that column and that file. This plan does not call them and does not branch on their absence. Depends stay **05**, **09**, and **10** (phone mount). |
| Theme `policy_warning` was named on `THEME_LEVERS` in `brainPulseUtils.ts`. The live map is `brainLogCore.ts`. | Add `policy_warning` to `PulseItem["theme"]` and to `THEME_LEVERS` in `brainLogCore.ts` (`policy_warning` → `policy`). |
| `policy` is not a `canonicalLever`. | Do not open an experiment. Do not call `windowFor`. Do not edit `LEVER_ALIASES` (plan 07). |
| Shared files and Execution locks disagreed (locks solo-locked sensors, `amazonAuthUtils.ts`, and `adminNav.js`). | Solo locks are `brain-safe-act/index.ts`, `brain-ebay-pulse/index.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, and `pages/admin/brain.html`. Do not edit `adminNav.js`. |
| Gated prompts said "Auto runs…" and pasted Pulse, Cron, RLS, and rollback CLI those phases do not all use. Close used `-Chain`. `Auto-run-gated` was on while phase 13 can call eBay. | **Auto-run-gated:** off. Phase 11 applies `20270214` and `20270214b`, audits RLS, deploys both functions, and runs `--unauth-check`. Phase 12 is the phone paste plus two SQL reads. Phase 13 invokes `--mode policy_ingest` only when phase 1 wrote `TOKEN_HELPER`. Close marks Done without `-Chain`. |
| Do-not-list used the fail-open helper. | Own query. Error, missing row, null, or true refuses that SKU. Only exact false may proceed. |
| Smojo slug was `complete plan brain/policy-guard`. | `"complete plan 27-policy-guard"`. |
| Prefix `20270214` was only a reservation. | Claimed. Checked 2026-12-09: no `supabase/migrations/20270214*` file. Neighbors: plan 26 `20270213`, plan 28 `20270215`. |

## Audit 2026-12-10

Checked against the repo, plans 14, 25, 38, and 39, and the DO-NOT-LIST, ORG, USAGE, and CHANNELS locks.

| Change | Why |
|---|---|
| Qty-lower carve-out | Guard on every preview and confirm would have let a lookup error block `ebay_qty_lower`, the oversell fix. Lower-only now warns, never refuses. |
| Named export `checkBrainPolicy` | Plans 28, 29, and 30 depend on this module and named three different shapes. |
| Away mode | Decided: guard and paste ignore away mode (protective, light). |
| Order and files | Shares solo files with 29, 30, and 28, so it runs first and alone (Parallel check 2026-12-10). |
| Profit | Phase 15 runbook adds a 30-day top-rule-hits query so Justin can disable a noisy rule that blocks sales. |
| Plan 39 | No overlap. Later golden cases may read `policy_flags`; no work here. |
| Checked, unchanged | Prefixes `20270214` and `20270214b` are free; `brainPolicy.ts` does not exist yet; 05, 09, and 10 are Done. |

## Not this plan

- Ending a listing, rewriting a title (plan 14), or creating a listing (plan 28).
- A new edge function. No `ebay-compliance-check`.
- Scraping VeRO lists or eBay pages. Brand rows are pasted by Justin.
- Changing `ebayDoNotList.ts`. Old callers stay as they are. New call sites use `brainPolicy.ts`.
- `site_only_backorder` and `siteBackorderGuard.ts` (plan 17).
- Auto-send of buyer messages. The eBay messaging scope stays with the owner (plan 12).
- Editing `js/shared/adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **05**, **09**, and **10** Status start with `Done`. `_shared/brainLog.ts`, `brain_settings`, and `pages/admin/brain.html` exist. Phase 1 stops otherwise. |
| Shape | Table `brain_policy_rules`: id, channel, kind, severity (`block` or `warn`), pattern, source_url, enabled, note. RLS copied from `20261117_brain_act_log.sql`. |
| Always on | Even with zero rule rows, the guard reads `products.ebay_do_not_list` with its own query. Lookup error refuses the write. |
| Do-not-list | Refuse the marketplace write unless `ebay_do_not_list === false`. Do not call `loadEbayDoNotListProductIds` or `isEbayDoNotListProductCode`. |
| Categories | Seed rows for liquids (block eBay and Amazon, warn on site) and electronics (warn, not a blanket block). Amazon and TikTok pack rows are disabled hooks, not live calls. |
| Claims | Seed a few off-platform and prohibited-claim patterns (phone, email-me, whatsapp, cure, guaranteed authentic). Justin can disable a row. VeRO names start empty. |
| Effect | `block` refuses that SKU only. `warn` writes `policy_flags` on the decision and one bell theme `policy_warning`, severity `action`. Neither sets `acts_enabled` false. | Exempt: `ebay_qty_lower` and `ebay_qty_undo` (lower-only, protective). A lookup error or a block never refuses those two; the guard may only add a warn. Create, relist, price, ads, bundle, listing, image, and qty-raise acts get the full guard.
| Export | `_shared/brainPolicy.ts` exports `checkBrainPolicy({ sb, channel, productId, text? })` returning `{ allowed, blocks, warns, refusal }`. Plans 28, 29, and 30 call this one name. |
| Away mode | The guard, `policy_paste`, and `policy_warning` bells ignore `away_mode` (protective and light). Do not add them to `AWAY_PRICE_ACTS`. |
| Theme | `policy_warning` on `PulseItem["theme"]` and `THEME_LEVERS.policy_warning = "policy"` in `brainLogCore.ts`. `canonicalLever("policy")` is null. No experiment. No `windowFor`. |
| Ingest | Phase 1 writes exactly one line: `TOKEN_HELPER: <path>` or `NO_TOKEN_HELPER`. Mode `policy_ingest` on `brain-ebay-pulse` follows that line. `TOKEN_HELPER` calls only the two documented GETs. `NO_TOKEN_HELPER` returns `ingest_not_configured` and writes zero rows. No write endpoint. Not on a cron. |
| Paste | Mode `policy_paste` on `brain-safe-act` (admin JWT, same as the other safe-act modes; no cron secret). Paste form is one column, large type, one submit, mounted on `pages/admin/brain.html`. |
| Phone | The bell row is the alert. No desktop-only step. Plan 10 owns `BELL_THEME_PAGES`; this plan does not add a key. |
| Usage | Paste and ingest are light. |

## Constraints

- Workers never apply, deploy, call eBay, or print tokens.
- Do not edit `brainPulseSensors.ts`, `ebay-manage-listing`, `ebay-manage-ads`, `ebayDoNotList.ts`, `brainExperimentCore.ts`, or `js/shared/adminNav.js`.
- Do not run beside plan 25 or 26 while `brain-ebay-pulse` is open, or beside plan 28 while `brain-safe-act` is open. Plan 28 depends on this plan.
- Order is 27, then 29, 30, 28. They share `brain-safe-act`, `brain-ebay-pulse`, `brainPulseUtils.ts`, and `brainLogCore.ts`, so none of them runs beside this plan. Promote 29 only after this plan is Done.
- A policy row is data. Do not hard-code the pattern list inside `brainPolicy.ts` except the `ebay_do_not_list` check.
- Preserve pulse modes `preview`, `send`, `store`, `score`, `evaluate`, `heartbeat`, `chat`, `support`, and `restock`. Branch `policy_ingest` before `runAllSensors`. The store-path filter stays inside `store`, after sensors, before inserts.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Official compliance pull or paste only? | Paste is required. The official GET runs in phase 13 only when phase 1 wrote `TOKEN_HELPER`. |
| Freeze every write when one warning lands? | No. Block that SKU. Leave `acts_enabled` as it was. |
| Seed VeRO brand names? | No. Empty until you paste them. |
| Electronics: block or warn? | Warn. Liquids stay block on marketplaces. |

## Shared files

Edits `supabase/functions/brain-safe-act/index.ts` (`policy_paste` and the guard on preview and confirm), `supabase/functions/brain-ebay-pulse/index.ts` (`policy_ingest` before `runAllSensors`, and the store insert filter), `supabase/functions/_shared/brainPulseUtils.ts` (`PulseItem` theme), `supabase/functions/_shared/brainLogCore.ts` (`THEME_LEVERS`), and `pages/admin/brain.html` (one Policy mount). Adds `_shared/brainPolicy.ts` and `js/admin/brain/policyPaste.js`. Does not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, `ebay-manage-ads`, `siteBackorderGuard.ts`, or `ebayDoNotList.ts`. Do not run beside plan 25 or 26 on pulse, or beside plan 28 on `brain-safe-act`.

## Parallel chats

```text
OK:   phase 2 (P) beside phase 9 (P) after phase 1; phase 4 (D) then phase 5 (F) while phase 9 is docs
NOT:  solo beside anything; two phases on brain-safe-act or brain-ebay-pulse at once
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/27-policy-guard-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. Unauthenticated check is `node scripts/supabase/invoke-brain-pulse.mjs --fn <fn> --unauth-check` (expects 401).
- `insertDecision` only with status `proposed` or `approved`. Paste and warn decisions are `proposed`. Do not transition them in this plan. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. Theme `policy_warning` is added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainLogCore.ts`. Do not edit `BELL_THEME_PAGES`.
- Smoke paste sets `payload.is_test` true and a dedupe_key prefix `test:`.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-safe-act/index.ts`, `brain-ebay-pulse/index.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `pages/admin/brain.html`. Do not edit `brainPulseSensors.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- A scan, dry run, or `NO_TOKEN_HELPER` ingest writes zero rows.
- Reserved migration prefix `20270214`. Files: `20270214_brain_policy_rules.sql`, `20270214b_brain_policy_category_seed.sql`. Phase 1 confirms no file and no other plan already uses `20270214`. Do not take plan 26's `20270213` or plan 28's `20270215`.
- Paste does not change `acts_enabled`. `policy_ingest` branches before `runAllSensors`. Keep `preview`, `send`, `store`, `score`, `evaluate`, `heartbeat`, `chat`, `support`, and `restock`.
- `brain-safe-act` stays admin JWT. Do not accept `x-cron-secret` on `policy_paste`. Do not call it with `invoke-brain-pulse.mjs`.

## How to execute

1. Wait until plans **05**, **09**, and **10** are `Done` and `_shared/brainLog.ts`, `brain_settings`, and `pages/admin/brain.html` exist. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 27-policy-guard"`. Smojo verifies 05, 09, and 10 are `Done` and no conflicting `brain-ebay-pulse` plan (25 or 26) or `brain-safe-act` plan (28) is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/policy-guard phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at gated phases 11–13 for Justin's go in that chat. Standing go does not cover the phase 13 eBay read. After go, run the local CLI in the PROMPTS block. Never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## ENDGAME notes

The map's gate is apply + deploy, depends 05 and 09. This README also gates the paste smoke and the official read, and it hard-requires plan 10 because the paste form mounts on `pages/admin/brain.html`. It does not take plan 17's backorder flag. `ebay-compliance-check` stays unbuilt. The phase-count paragraph in ENDGAME still stops at plan 24. This plan does not edit ENDGAME. Plan 24 is not the final close (plan 40 is).

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#27-policy-guard`](../INSPIRATION.md#27-policy-guard). Sources: [`../inspiration/`](../inspiration/).
