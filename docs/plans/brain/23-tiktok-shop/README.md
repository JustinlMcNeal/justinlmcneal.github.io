# KK Brain — TikTok Shop

**Goal:** After Amazon (plan 21) is Done and the owner says go, add TikTok Shop as another channel on this Brain: official seller requirements, a policy pack, listing sync through an official API, and list-everywhere defaults that still honor do-not-list, IP, and site-only backorder.

**Done when:** Plan 21 is Done or the owner skipped Amazon in writing; trailing 30-day Orders profit is recorded; seller requirements and API access are written from official docs; either one listing was synced and smoked on the official API with a decision-log row, or the owner recorded a skip because no official API was confirmed; do-not-list and backorder SKUs were not listed; indexes say Done.

**Status:** Not started

**Auto-chain:** off

**Gated phases:** 8, 9

**Auto-run-gated:** off

Phases 8-9 can deploy and list on TikTok. Phase 9 is a marketplace write, so Auto-run-gated stays off. Standing go does not cover that write. An unconfirmed API records a skip and calls nothing.

There is no extra dollar gate in ENDGAME. The gate is Amazon stable (plan 21 Done) plus a written owner go. Workers never call TikTok.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · end game [`../ENDGAME.md`](../ENDGAME.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · vision [`../01-foundation/VISION.md`](../01-foundation/VISION.md) · [`../21-amazon-pod/`](../21-amazon-pod/) · [`../05-decision-log/`](../05-decision-log/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Channel order is eBay, then Amazon, then TikTok Shop. A profile link (`https://tiktok.com/@karrykraze` in `js/shared/socialLinks.js`) is not a shop. Grep of `supabase/functions` on 2026-12-05 found no TikTok Shop function, table, or client.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Phase 1 read plan 21 and promoted on a story, with no hard stop if `brainLog`, `brain_settings`, or `ebayDoNotList.ts` were missing. | Hard-stop the go path unless plan **21** is `Done` (a written waiver must name it), the owner wrote go, and those three artifacts exist. A written "skip TikTok Shop" does not promote. |
| Boilerplate put `THEME_LEVERS` on `brainPulseUtils.ts` and listed pulse, `brain-safe-act`, `amazonAuthUtils`, and `adminNav.js` as solo locks. This plan adds no theme. | Do not edit `PulseItem`, `brainLogCore.ts`, pulse, sensors, `brain-safe-act`, `amazonAuthUtils.ts`, or `adminNav.js`. Solo locks are the TikTok files only. |
| Gated prompts 8-9 said "Auto runs…" and named no CLI. Close used `-Chain`. | Owner-go CLI for the mapping migration, RLS audit, and `tiktok-shop-sync` deploy. The one listing stays owner-go. Close Done without `-Chain`. |
| Execution locks pasted an experiment status map and a day-count habit this plan does not use. | No `brain_experiments` row. Do not call `windowFor`. Do not add a `canonicalLever` alias. |
| Smojo slug was `complete plan brain/tiktok-shop`. | `"complete plan 23-tiktok-shop"`. |
| Score check already allows platform `tiktok`. The heat view does not pivot it. | This plan lists. It does not score and does not edit `v_brain_sku_scores_heat`. |

## Not this plan

- Posting organic TikTok videos (plan 22 is Instagram, Facebook, and Pinterest).
- Scraping TikTok pages or unofficial seller APIs.
- Etsy, in-person sales, or ending listings.
- Rebuilding Amazon.
- Listing do-not-list, IP-blocked, or site-only backorder SKUs.
- A SKU-score change, a Pulse theme, or a heat-view column.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan **21** Done, then a written owner go. A written waiver must name plan 21. Plan 20 is already required by 21. A written "skip TikTok Shop" does not promote. |
| Profit | Read and record Orders-page trailing 30-day profit (`complete` and `estimated_no_ad_fee`; 500-row slice rule). Do not invent a TikTok dollar gate. |
| List everywhere | Default on for SKUs that are listable on eBay and Amazon. Exceptions: do-not-list, IP, site-only backorder (CHANNELS.md, VISION.md). |
| Ban risk | Official seller docs and an official API only. If phase 3 cannot name an endpoint and an auth scheme from TikTok's own docs, later phases ship a guard that returns `api_unconfirmed` and contain no guessed URL. |
| Writes | Decision log, kill switch, and caps. First live write is the gated smoke, one listing, confirm. End-listing stays human. |
| Acts | Start at sync of qty or a single create the official API documents. No price experiments in this plan. |
| Experiments | None. Quantity-sync decisions use lever `qty`. A single create uses lever `listing`. `canonicalLever` maps neither. Do not call `windowFor`. Do not add an alias. |
| Usage | A scheduled sync, if the official API exists, is light when it is a bounded qty push. Research write-ups are light. No Super-pool scrape. This plan does not schedule a cron. |
| Function cap | 101 function folders on 2026-12-05 after a 402. A new `tiktok-shop-sync` directory is allowed only as a file until phase 8, and phase 8 retires one deployed function first if deploy returns 402. The owner names that function. |
| Auth | `verify_jwt = false` with admin JWT or `x-cron-secret` in code, plus a config.toml block, and only if the function file is actually written. |
| Score | Platform `tiktok` is already on the plan 06 check. Leave scoring and the heat view alone. |

## Constraints

- Phase 1 re-greps. Planning already found no `tiktok` string under `supabase/functions`. Marketing pages and `docs/todo.md` mention TikTok the profile, not Shop.
- Do not copy eBay listing payloads across. Map only fields the official docs name.
- `ebay_do_not_list` SKUs stay off TikTok until a written per-SKU allow (same default as Amazon).
- If the owner skips this pod, write "skipped by owner" and the date in this README. Plan 24 treats that as closed.
- No new table unless phase 3 names the listing id field to store. RLS, if a table is created: copy `20261117_brain_act_log.sql` (admin read via `COALESCE(public.is_admin(), false)`, service role all, revoke anon and public, grant authenticated SELECT only). No view.
- Do not edit `brainPulseUtils.ts` or `brainLogCore.ts`. This plan adds no Pulse theme and no `BELL_THEME_PAGES` key.

## Open owner questions

| Question | Default if the owner shrugs |
|---|---|
| Profit or revenue wording? | Combined monthly profit stays the shop's fiscal language. TikTok adds no new dollar gate. |
| Start research before Amazon is Done? | No. Phase 1 refuses to promote until plan 21 is Done, unless the owner overrides in writing and names plan 21. |
| Which seller region? | United States, until the owner writes otherwise. |
| Skip the pod? | No. A skip happens only when the owner writes "skip TikTok Shop". |

## Shared files

May add `supabase/functions/tiktok-shop-sync/index.ts`, `supabase/functions/_shared/brainTiktokPolicy.ts`, one `[functions.tiktok-shop-sync]` block in `supabase/config.toml`, and `supabase/migrations/20270210_tiktok_shop_listing_map.sql` when phase 3 names a listing id. Calls `_shared/brainLog.ts` and does not edit it.

Does **not** edit `js/shared/adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, `ebay-manage-listing`, `ebay-manage-ads`, or `v_brain_sku_scores_heat`. The config.toml edit is that one block. Do not rewrite other blocks.

## Parallel chats

```text
OK after phase 1: phase 2 with phase 3 (different docs)
NOT: phase 6 with phase 7 if they ever touch one file — they must not; policy module and sync function stay apart
NOT: solo beside anything
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off. A written "skip TikTok Shop" does not promote.
- Proof is Node 24: `node scripts/brain/23-tiktok-shop-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. When phase 5 creates a table, phase 8 runs `--audit-rls` on that table and requires `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy tiktok-shop-sync --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. On HTTP 402, one retry only, and only after the owner names the function to retire.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Do not DELETE `brain_decisions`. Do not insert `brain_experiments`.
- Lever text is `qty` for a quantity sync and `listing` for a single create. Do not call `windowFor`. Do not add a `canonicalLever` alias.
- This plan writes no `brain_notifications` theme. Do not edit `PulseItem` or `THEME_LEVERS`. Do not edit `BELL_THEME_PAGES`.
- Synthetic rows in worker self-tests set `payload.is_test` true. The one live listing is real and is not `is_test`. Do not DELETE `brain_decisions`.
- Fail closed unless `ebay_do_not_list === false`. Lookup error is not listable. Never auto-end a listing. List-everywhere still excludes IP and site-only backorder.
- Solo locks for this plan: `brainTiktokPolicy.ts`, `tiktok-shop-sync/index.ts`, the one `config.toml` block, and the `20270210` migration when it exists. Do **not** edit `brain-ebay-pulse`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `brain-safe-act`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270210` (`20270210_tiktok_shop_listing_map.sql` only when API.md names a listing id). Checked 2026-12-08: no file in `supabase/migrations/` starts with `20270210`, and no other plan README reserves it. Do not take `20270209` (plan 22) or `20270211` (unclaimed; plan 24 reserves none). A second file uses a letter suffix. `api_unconfirmed` writes `NO-TABLE.md` and no CREATE TABLE.
- If phase 3 cannot name official endpoints, the function returns `api_unconfirmed` and contains no URL. Do not guess a host.
- This plan does not schedule cron and does not call `invoke-brain-pulse.mjs`.

## How to execute

1. Wait until plan **21** is `Done`, or a written waiver in this README names plan 21. The go path also needs a written owner go. Leave **Auto-chain:** off until promote. A written "skip TikTok Shop" does not promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 23-tiktok-shop"`. On the go path, Smojo verifies plan 21 and the owner go, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/tiktok-shop phase N` (one phase per chat; parallel prep chats update `PHASES.md` via `mark-phase.ps1`).
4. **Auto-run-gated:** off. Smojo stops at gated phases 8-9 for Justin's go in that chat (standing go does not cover a TikTok deploy that can list, or the live listing). After go, run the local CLI in the PROMPTS block. Never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. An owner skip still closes, with the words skipped by owner. Close marks Done **without** `-Chain`.

## ENDGAME notes

ENDGAME gates this pod on "21 stable" and "owner go", not on a dollar figure. The $150 and $200 gates belong to plans 21 and 22. This plan still reads the Orders profit SOT so the number is on paper. Nothing in the functions tree implements TikTok Shop today. The score table already allows platform `tiktok`; scoring it is not this plan.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#23-tiktok-shop`](../INSPIRATION.md#23-tiktok-shop). Sources: [`../inspiration/`](../inspiration/).
