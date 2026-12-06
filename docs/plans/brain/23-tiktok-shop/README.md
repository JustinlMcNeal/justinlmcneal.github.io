# KK Brain — TikTok Shop

**Goal:** After Amazon (plan 21) is Done and the owner says go, add TikTok Shop as another channel on this Brain: official seller requirements, a policy pack, listing sync through an official API, and list-everywhere defaults that still honor do-not-list, IP, and site-only backorder.

**Done when:** Plan 21 is Done or the owner skipped Amazon in writing; trailing 30-day Orders profit is recorded; seller requirements and API access are written from official docs; either one listing was synced and smoked on the official API with a decision-log row, or the owner recorded a skip because no official API was confirmed; do-not-list and backorder SKUs were not listed; indexes say Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 8, 9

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

## How to execute

1. Auto-chain stays off until promotion.
2. Phase 1 records profit and promotes only with plan 21 Done and a written owner go, or a written override.
3. One PROMPTS block per chat.
4. Phases 8 and 9 are Auto with owner go. If the API is unconfirmed, they record the skip instead of calling TikTok.
5. Close updates this README, both indexes, and the roadmap.

## ENDGAME notes

ENDGAME gates this pod on "21 stable" and "owner go", not on a dollar figure. The $150 and $200 gates belong to plans 21 and 22. This plan still reads the Orders profit SOT so the number is on paper. Nothing in the functions tree implements TikTok Shop today.
