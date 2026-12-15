# TikTok Shop — phases

**One phase per job.** Auto-chain off until promoted. `**Auto-run-gated:** off` — gated phases **8, 9** wait for Justin's go (deploy only when an official API exists, then one live listing; standing go does not cover that write). Every phase marks via `mark-phase.ps1 -Chain` (close: Done without `-Chain`). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / research / locks (docs) |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

No admin-UI phase: approval for the first listing is the gated smoke, not a new page. No Pulse theme and no score change.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Gate check + findings | Not started | - | solo | Require `_shared/brainLog.ts`, `brain_settings`, and `_shared/ebayDoNotList.ts` on the go path (else leave Not started). Read plan 21 status, Orders trailing 30d profit (`complete` and `estimated_no_ad_fee`; 500-row slice rule), and grep the repo for a TikTok Shop client or table. Record the owner go if it is in writing. Promote only when plan 21 is Done and the owner has said go, or a written waiver names plan 21. A written "skip TikTok Shop" adds `Skipped by owner: yes` and does not promote. Confirm prefix `20270210` is free. On promote set Auto-chain on and leave Auto-run-gated off. | README quotes profit, plan 21 status, and the grep; phase 1 Done only on pass, a named waiver, or a written skip; on a plain fail leave this row Not started | Call TikTok; apply for a seller account; edit Amazon code; promote on a plain fail; add a score or a Pulse theme |
| 2 | Seller requirements | Not started | 1 | P | Write REQUIREMENTS.md from TikTok Shop's own seller docs for the region in the README (default US): eligibility, catalog, fulfillment, what this account would need | REQUIREMENTS.md cites official URLs and lists open account gaps; phase 2 Done | Scrape the app; create the seller account; spend |
| 3 | API access findings | Not started | 1 | P | Write API.md from TikTok's official partner or seller API docs: auth scheme, listing and qty endpoints, id fields. If a name is not in those docs, write `api_unconfirmed` and stop | API.md either names endpoint, auth, and id fields with URLs, or says `api_unconfirmed`; phase 3 Done | Invent a URL; call the API; add a secret |
| 4 | Policy pack | Not started | 2 | P | Write POLICY.md: list-everywhere for SKUs listable on eBay and Amazon; exclude `ebay_do_not_list`, IP, and site-only backorder; end-listing human; one-listing smoke | POLICY.md states those exclusions including the five do-not-list codes; phase 4 Done | Add a column; call TikTok |
| 5 | Listing map migration or no-table | Not started | 3 | D | If API.md names a listing id, write `supabase/migrations/20270210_tiktok_shop_listing_map.sql` (`NOT APPLIED`) for that id plus sku and qty. RLS copied from `20261117_brain_act_log.sql`. If it says `api_unconfirmed`, write NO-TABLE.md and no CREATE TABLE | One of those files exists and matches the API.md result; the SQL file is not applied; phase 5 Done | Apply SQL; invent columns; take prefix `20270209` or `20270211`; add a view |
| 6 | Policy module | Not started | 4 | F | Pure module or source-scan self-test (no Deno, no node: import). Add `_shared/brainTiktokPolicy.ts` that encodes list-everywhere and the exclusions, fail closed when the do-not-list lookup errors | File exists; `node scripts/brain/23-tiktok-shop-p6-selftest.mjs` exits 0; phase 6 Done | Fetch; edit the sync function (it does not exist yet); edit pulse or brainLogCore.ts |
| 7 | Sync function file | Not started | 3,5,6 | F | Source-scan self-test (do not import the edge file; no `node:` import). If API.md names official endpoints, add `tiktok-shop-sync/index.ts` and a config.toml block (`verify_jwt` false, admin JWT or `x-cron-secret`). Build the payload, log a decision (lever `qty` or `listing`, no experiment, no `windowFor`), honor the kill switch, and do not call fetch from any path a worker runs. If `api_unconfirmed`, the file only returns that error and contains no URL | The function file matches API.md; `node scripts/brain/23-tiktok-shop-p7-selftest.mjs` exits 0; config.toml block exists only when endpoints are real; phase 7 Done | Deploy; call TikTok; guess an endpoint; edit brainTiktokPolicy.ts in this phase; schedule a cron |
| 8 | Deploy | Not started | 7 | solo | Gated. Wait for Justin's go. Standing go does not cover a deploy that can list. If the function has real endpoints, apply the phase 5 migration, require `RLS_AUDIT_PASSED`, then deploy `tiktok-shop-sync`. If deploy returns 402, retire one function the owner named, then retry once. If `api_unconfirmed` or skipped by owner, deploy nothing and record the skip | README says deployed or skipped `api_unconfirmed` or skipped by owner; phase 8 Done | Smoke a listing in this phase; call an unofficial API; pick a function to retire without the owner; invoke Pulse |
| 9 | Live smoke one listing | Not started | 8 | solo | Gated. Wait for Justin's go. Standing go does not cover a marketplace write. If deployed, sync one owner-picked listable SKU and verify it. Decision row required. If phase 8 skipped, record skipped and do not call the network | EVIDENCE.md has either one verified listing or the skip sentence; phase 9 Done | A second SKU; a do-not-list SKU; end a listing; schedule a cron |
| 10 | Runbook | Not started | 9 | X | Write RUNBOOK.md for the path that actually shipped (live sync or skipped) | RUNBOOK.md linked from the README; phase 10 Done | Change live secrets |
| 11 | Indexes + plan close (solo) | Not started | 10 | solo | Confirm phases 1-10 are Done. Set Status Done (date) and Auto-chain off on this README; Done (date) on both indexes and the roadmap. An owner skip still closes, with the words skipped by owner. Leave Auto-run-gated off. Mark phase Done **without** `-Chain`. | Four statuses Done (date); phase 11 Done | Leave the roadmap Not started; start plan 24's audit here |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 requirements | Phase 3 API findings | — |
| Phase 4 policy doc (after 2) | — | — |

**Solo:** 1, 8, 9, 11. Phases 6 and 7 are different files. This plan does not edit `brain-ebay-pulse`.
