# KK Brain — policy guard

**Goal:** Run one policy check before any Brain write or draft. Rules live in a table. A hit is understood and corrected for that SKU. It never flips the global kill switch.

**Done when:** `brain_policy_rules` is live with admin-only read; `_shared/brainPolicy.ts` fails closed when the table or the do-not-list lookup errors; `brain-safe-act` and the pulse insert path call it; a phone paste form creates one `policy_warning` bell item; a gated official read either stores one compliance summary or records that no client exists; `acts_enabled` stays untouched by a warning; a runbook says what Justin does on the phone.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12, 13
**Auto-run-gated:** on

Gated phases apply SQL, deploy, send the paste through the live function, or call an eBay read. Workers write files only. Smojo runs 11-13 under the standing go (2026-12-07). No marketplace write.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · events [`../01-foundation/ARCHITECTURE.md`](../01-foundation/ARCHITECTURE.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · helper [`../../../supabase/functions/_shared/ebayDoNotList.ts`](../../../supabase/functions/_shared/ebayDoNotList.ts) · compliance notes [`../../../docs/ebayAPI/ebayAPI_001.md`](../../../docs/ebayAPI/ebayAPI_001.md)

## Why

`policy_warning` in ARCHITECTURE means understand and correct, not a blanket write freeze. Today `ebayDoNotList.ts` returns an empty set when the lookup errors (fail open). There is no rules table. Docs list `GET /sell/compliance/v1/listing_violation_summary` and `GET /sell/analytics/v1/seller_standards_profile`, and a planned function `ebay-compliance-check` that is not in `supabase/functions`. Plan 17's helper, when it exists, is `_shared/siteBackorderGuard.ts` on `products.site_only_backorder`.

## Not this plan

- Ending a listing, rewriting a title (plan 14), or creating a listing (plan 28).
- A new edge function. No `ebay-compliance-check`.
- Scraping VeRO lists or eBay pages. Brand rows are pasted by Justin.
- Changing `ebayDoNotList.ts` so old callers fail closed. New call sites use `brainPolicy.ts`, which fails closed.
- Auto-send of buyer messages. The eBay messaging scope stays with the owner (plan 12).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 05 and 09 Done (decision log and `brain_settings`). Phase 1 stops if either is missing. |
| Shape | Table `brain_policy_rules`: id, channel, kind, severity (`block` or `warn`), pattern, source_url, enabled, note. RLS copied from `20261117_brain_act_log.sql`. |
| Always on | Even with zero rule rows, the guard reads `products.ebay_do_not_list` and, if the column exists, `site_only_backorder`. Lookup error refuses the write. |
| Backorder | Call `siteBackorderGuard` if that file exports a function. If the file is missing, read `site_only_backorder`. If the column is missing, refuse marketplace create and allow a site-only note. Never invent a second flag name. Wait copy stays 4-6 weeks. |
| Categories | Seed rows for liquids (block eBay and Amazon, warn on site) and electronics (warn, not a blanket block). Amazon and TikTok pack rows are disabled hooks, not live calls. |
| Claims | Seed a few off-platform and prohibited-claim patterns (phone, email-me, whatsapp, cure, guaranteed authentic). Justin can disable a row. VeRO names start empty. |
| Effect | `block` refuses that SKU only. `warn` writes `policy_flags` on the decision and one bell theme `policy_warning`, severity `action`. Neither sets `acts_enabled` false. |
| Ingest | Paste mode `policy_paste` on `brain-safe-act` (admin JWT). Official read is mode `policy_ingest` on `brain-ebay-pulse` and only calls the two documented GETs, only in the gated phase, only if phase 1 names an existing token helper. Otherwise the mode returns `ingest_not_configured`. |
| Phone | Paste form is one column, large type, one submit. The bell row is the alert. No desktop-only step. |
| Usage | Paste and ingest are light. Ingest is not on a cron. |

## Constraints

- Workers never apply, deploy, call eBay, or print tokens.
- Do not edit `brainPulseSensors.ts` (plan 26), `ebay-manage-listing`, `ebay-manage-ads`, or `js/shared/adminNav.js`. The generic bell already shows title and detail.
- Do not run beside plan 25 or 26 while `brain-ebay-pulse` is open, or beside plan 28 while `brain-safe-act` is open. Plan 28 depends on this plan.
- A policy row is data. Do not hard-code the pattern list inside `brainPolicy.ts` except the column checks named above.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Official compliance pull or paste only? | Paste until gated phase 13 records a real read. No new function. |
| Freeze every write when one warning lands? | No. Block that SKU. Leave `acts_enabled` as it was. |
| Seed VeRO brand names? | No. Empty until you paste them. |
| Electronics: block or warn? | Warn. Liquids stay block on marketplaces. |

## Shared files

Edits `supabase/functions/brain-safe-act/index.ts` and `supabase/functions/brain-ebay-pulse/index.ts`. Adds `_shared/brainPolicy.ts`, `js/admin/brain/policyPaste.js`, and a mount on `pages/admin/brain.html` only if that file already exists; otherwise the module exports `renderPolicyPaste(el)` and FEED says plan 10 mounts it. Does not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phase 2 (P) beside phase 9 (P) after phase 1; phase 4 (D) then phase 5 (F) while phase 9 is docs
NOT:  solo beside anything; two phases on brain-safe-act or brain-ebay-pulse at once
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/27-policy-guard-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270214`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Do not use the fail-open do-not-list helper. Refuse unless `ebay_do_not_list === false` on marketplace channels. A table read error refuses.
- Theme `policy_warning` goes on `PulseItem["theme"]` and `THEME_LEVERS`. This plan does not edit `adminNav.js`.
- `policy_ingest` returns `ingest_not_configured` and writes zero rows when no helper exists. It never calls a write endpoint.
- Paste does not change `acts_enabled`. Reserved migration prefix `20270214`. New modes branch before `runAllSensors`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/policy-guard`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. Gated phases run under **Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI in that PROMPTS block. No marketplace write, no spend, no customer email or push, and no push to main.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## ENDGAME notes

The map says apply + deploy. This README also gates the paste smoke and the official read. `ebay-compliance-check` stays unbuilt because of the function cap. Plan 24 is not the final close. ENDGAME's phase-count paragraph still stops at plan 24.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#27-policy-guard`](../INSPIRATION.md#27-policy-guard). Sources: [`../inspiration/`](../inspiration/).
