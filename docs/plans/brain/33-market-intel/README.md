# KK Brain — market intel

**Goal:** Store comps and demand from approved sources only, and show price position and title-keyword gaps Justin can use, without scraping eBay or moving a price.

**Done when:** `POLICY.md` names every allowed source and leaves both Apify actors unaccepted; `brain_market_comps` is live with admin-read RLS; a pasted row (no HTTP to eBay) shows on `v_brain_price_position`, `v_brain_title_keyword_gap`, and `v_brain_demand_own`; the phone paste screen works; plans 14, 16, and 19 are told to read those views and not to reprice; the runbook exists. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 10, 11

Gated phases apply SQL, deploy `brain-ebay-pulse`, and push the admin tab. Auto runs them with Justin's go. Workers write files only. No phase spends Apify money.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · [`../07-learning-loop/`](../07-learning-loop/) · [`../19-new-item-sourcing/`](../19-new-item-sourcing/)

## Why

Plans 14, 16, and 19 need a price and a title comparison. CHANNELS allows Seller Hub, Terapeak exports, own analytics, stored comps, and Apify actors only after a written risk accept. The repo has no Terapeak client and no eBay Analytics client (grep 2026-12-06). Own sold prices already live in `v_ebay_product_recent_sales` (`sold_price_cents`, migration `20260512_ebay_product_recent_sales_view.sql`). Listing price is `products.ebay_price_cents` (fallback `products.price` in `20261115_parcel_plan_items.sql`). Pulse already says CTR is unwired (`brainPulseSensors.ts`).

## Not this plan

- Scraping eBay pages, Terapeak HTML, or Seller Hub HTML.
- Scrape-to-reprice, competitor auto-follow, or any call to `ebay-manage-listing` or `ebay-manage-ads`.
- Calling the Apify eBay-sold actor or the 1688 image-search actor. Plan 19 already leaves both unapproved.
- A new edge function. The project is at the function cap (402 on 2026-12-05).
- Approving a title or a price. Those acts stay in plans 14 and 16.
- Amazon or TikTok research.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Depends | Plan 07 Done before promote (experiment rules exist so a later title or price act can be one lever). |
| Policy first | Phase 2 writes `POLICY.md`. Phases 3-14 cite it. Allowed: paste or upload of Seller Hub, Terapeak, and own exports; rows already in `v_ebay_product_recent_sales` and `analytics_daily`. Forbidden: eBay-page scrape, scrape-to-reprice, auto-follow. |
| Apify | Named in the policy as not accepted. `source` values `apify_sold` and `apify_1688` are rejected by the ingest mode until `POLICY.md` contains a dated owner line for that actor. This plan never adds that line. |
| Comps | `brain_market_comps` plus `brain_market_imports`. Sold price, sold date, source, title. RLS copied from `20261117_brain_act_log.sql`. Browser cannot insert. |
| Price position | View only. Compares `products.ebay_price_cents` to the median of stored comps and to own 90-day `sold_price_cents`. The label is context for plan 16. It is not a target price to push. |
| Keyword gap | View only. Tokens in stored comp titles that are absent from the title column phase 1 names (expect `products.name` unless phase 1 finds a real listing-title column). Plan 14 may draft from it. This plan does not write titles. |
| Demand | `v_brain_demand_own` from `analytics_daily` (`grain_type = product_day`) and own sales. Search-interest means our units, not a scraped trend. `ctr` stays null. |
| Host | `mode:"comps_ingest"` and `mode:"comps_void"` on `brain-ebay-pulse`. Admin JWT. No outbound HTTP. Paste is light. A scheduled crawl is not built. |
| Writes | Each ingest or void writes a decision row, lever `market_comp`, `usage_class` light, through `_shared/brainLog.ts`. This is not a marketplace act, so the kill switch does not block a paste. Do-not-list SKUs can be stored and cannot be sent to a marketplace act. |
| Phone | Paste, preview, and void are one-handed on the Brain page (large targets, 16px inputs). |
| Usage | Heavy research stays off. Apify, if ever accepted later, is its own budget (USAGE.md), not the Super pool. |

## Constraints

- Phase 1 stops if plan 07 is not Done, or if `brainLog.ts` is missing.
- Do not edit `brainPulseSensors.ts`, `js/shared/adminNav.js`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- `brain-ebay-pulse` and `pages/admin/brain.html` are shared. Those phases are solo. Stop if another chat has them dirty.
- If `docs/ops/brain-research-ban-risk.md` exists (plan 19), add a pointer to `POLICY.md`. Do not weaken plan 19's "no actor approved".
- New tables: RLS on, admin read via `COALESCE(public.is_admin(), false)`, service role all, revoke anon and public, grant authenticated SELECT only.
- Admin JS reaches the site only when phase 10 pushes. Workers do not push.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Approve the Apify eBay sold-listings actor? | No. Paste exports. |
| Approve the Apify 1688 image-search actor? | No. That actor stays with plan 19, still unapproved. |
| Pull Terapeak or Seller Hub through an API? | No. Paste or upload a file you already downloaded. |
| How often should comps refresh? | When you paste. No cron. |

## Shared files

Touches `supabase/functions/brain-ebay-pulse/index.ts` (two modes) and `pages/admin/brain.html` (one script tag). Adds `js/admin/brain/marketIntel.js`. Does not touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 2, 3, and 6 after phase 1 (policy doc, comps migration, demand view)
OK:   phases 4 and 5 after phase 3 (two view files)
NOT:  phase 7 or 9 beside anything (shared pulse file and brain.html)
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## How to execute

1. Leave Auto-chain off until Justin promotes this plan.
2. One phase per chat: `Do KK brain/market-intel phase N`.
3. Workers stop at the Exit. They do not apply, deploy, spend, or call a marketplace.
4. Phases 10 and 11 wait for Justin's go and run in Auto.
5. Close sets Status Done (date) here, in `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row.
