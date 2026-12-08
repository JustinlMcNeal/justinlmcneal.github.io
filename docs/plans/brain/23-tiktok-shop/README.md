# KK Brain — TikTok Shop

**Goal:** After Amazon (plan 21) is Done and the owner says go, add TikTok Shop as another channel on this Brain: official seller requirements, a policy pack, listing sync through an official API, and list-everywhere defaults that still honor do-not-list, IP, and site-only backorder.

**Done when:** Plan 21 is Done or the owner skipped Amazon in writing; trailing 30-day Orders profit is recorded; seller requirements and API access are written from official docs; either one listing was synced and smoked on the official API with a decision-log row, or the owner recorded a skip because no official API was confirmed; do-not-list and backorder SKUs were not listed; indexes say Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 8, 9
**Auto-run-gated:** off

Phases 8-9 can deploy and list on TikTok. Standing go does not cover a marketplace write. An unconfirmed API records a skip and calls nothing.

There is no extra dollar gate in ENDGAME. The gate is Amazon stable (plan 21 Done) plus a written owner go. Workers never call TikTok.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · end game [`../ENDGAME.md`](../ENDGAME.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · vision [`../01-foundation/VISION.md`](../01-foundation/VISION.md)

## Why

Channel order is eBay, then Amazon, then TikTok Shop. A profile link (`https://tiktok.com/@karrykraze` in `js/shared/socialLinks.js`) is not a shop. Grep of `supabase/functions` on 2026-12-05 found no TikTok Shop function, table, or client.

## Not this plan

- Posting organic TikTok videos (plan 22 is Instagram, Facebook, and Pinterest).
- Scraping TikTok pages or unofficial seller APIs.
- Etsy, in-person sales, or ending listings.
- Rebuilding Amazon.
- Listing do-not-list, IP-blocked, or site-only backorder SKUs.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan 21 Done, then owner go. Plan 20 is already required by 21. |
| Profit | Read and record Orders-page trailing 30-day profit. Do not invent a TikTok dollar gate. |
| List everywhere | Default on for SKUs that are listable on eBay and Amazon. Exceptions: do-not-list, IP, site-only backorder (CHANNELS.md, VISION.md). |
| Ban risk | Official seller docs and an official API only. If phase 3 cannot name an endpoint and an auth scheme from TikTok's own docs, later phases ship a guard that returns `api_unconfirmed` and contain no guessed URL. |
| Writes | Decision log, kill switch, and caps. First live write is the gated smoke, one listing, confirm. End-listing stays human. |
| Acts | Start at sync of qty or a single create the official API documents. No price experiments in this plan. |
| Usage | A scheduled sync, if the official API exists, is light when it is a bounded qty push. Research write-ups are light. No Super-pool scrape. |
| Function cap | 101 function folders on 2026-12-05 after a 402. A new `tiktok-shop-sync` directory is allowed only as a file until phase 8, and phase 8 retires one deployed function first if deploy returns 402. |
| Auth | `verify_jwt = false` with admin JWT or `x-cron-secret` in code, plus a config.toml block, and only if the function file is actually written. |

## Constraints

- Phase 1 re-greps. Planning already found no `tiktok` string under `supabase/functions`. Marketing pages and `docs/todo.md` mention TikTok the profile, not Shop.
- Do not copy eBay listing payloads across. Map only fields the official docs name.
- `ebay_do_not_list` SKUs stay off TikTok until a written per-SKU allow (same default as Amazon).
- If the owner skips this pod, write "skipped by owner" and the date in this README. Plan 24 treats that as closed.
- No new table unless phase 3 names the listing id field to store. RLS, if a table is created: copy `20261117_brain_act_log.sql` (admin read via `COALESCE(public.is_admin(), false)`, service role all, revoke anon and public, grant authenticated SELECT only).

## Open owner questions

| Question | Default if the owner shrugs |
|---|---|
| Profit or revenue wording? | Combined monthly profit stays the shop's fiscal language. TikTok adds no new dollar gate. |
| Start research before Amazon is Done? | No. Phase 1 refuses to promote until plan 21 is Done, unless the owner overrides in writing. |
| Which seller region? | United States, until the owner writes otherwise. |
| Skip the pod? | No. A skip happens only when the owner writes "skip TikTok Shop". |

## Shared files

Does not edit `js/shared/adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`. May add `supabase/functions/tiktok-shop-sync/index.ts`, `_shared/brainTiktokPolicy.ts`, `config.toml` block, and one migration file. Logs through `_shared/brainLog.ts`.

## Parallel chats

```text
OK after phase 1: phase 2 with phase 3 (different docs)
NOT: phase 6 with phase 7 if they ever touch one file — they must not; policy module and sync function stay apart
NOT: solo beside anything
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/23-tiktok-shop-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270210`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- If phase 1 cannot name official endpoints, the function returns `api_unconfirmed` and contains no URL. Do not guess a host.
- List-everywhere still fail-closes unless `ebay_do_not_list === false`. No auto-end.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/tiktok-shop`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## ENDGAME notes

ENDGAME gates this pod on "21 stable" and "owner go", not on a dollar figure. The $150 and $200 gates belong to plans 21 and 22. This plan still reads the Orders profit SOT so the number is on paper. Nothing in the functions tree implements TikTok Shop today.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#23-tiktok-shop`](../INSPIRATION.md#23-tiktok-shop). Sources: [`../inspiration/`](../inspiration/).
