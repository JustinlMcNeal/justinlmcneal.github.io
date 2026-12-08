# KK Brain market intel — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 10 and 11 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, spend, or call a marketplace. Every phase after phase 2 cites `POLICY.md`.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Require plan 07 Done and `_shared/brainLog.ts` present. Record the title column (expect `products.name` unless a real listing-title column exists), `products.ebay_price_cents`, `v_ebay_product_recent_sales.sold_price_cents`, and `analytics_daily` grain `product_day`. Record that no Terapeak or eBay Analytics client exists, that CTR is unwired, and the `[functions.*]` count. Note whether `docs/ops/brain-research-ban-risk.md` exists. Mark this plan Active on the plan README, both indexes, and the roadmap On promote set Auto-chain on and leave Auto-run-gated unchanged. | README has Phase 1 findings; indexes Active; phase 1 Done | Promote if 07 is not Done; add a function; call eBay or Apify; print secrets |
| 2 | Ban-risk policy | Not started | 1 | P | Write `POLICY.md` in this folder. Allowed sources: pasted Seller Hub, pasted Terapeak, own `v_ebay_product_recent_sales`, own `analytics_daily`. Forbidden: eBay-page scrape, scrape-to-reprice, competitor auto-follow. Name both Apify actors as not accepted. If the plan 19 ops file exists, add a pointer only | POLICY.md exists and both actors are unaccepted; phase 2 Done | Accept an actor; scrape; edit plan 19's README |
| 3 | Comps tables migration file | Not started | 1 | D | One new migration, next free prefix. Create `brain_market_imports` and `brain_market_comps` (sku, source, sold_price_cents, sold_on, title, currency default USD, external_ref, import_id). Source check includes seller_hub, terapeak_paste, own_sales, manual. RLS copied from `20261117_brain_act_log.sql` | File exists; anon revoked; authenticated SELECT only; phase 3 Done | Apply it; include an accepted Apify source; touch other tables |
| 4 | Price-position view | Not started | 3 | D | New migration file. `v_brain_price_position`: sku, our `ebay_price_cents`, median stored comp, median own 90-day `sold_price_cents`, and a text position label. Read-only. Comment says this is not a price to push | View file exists and selects no secret; phase 4 Done | Apply it; write `products.ebay_price_cents`; call eBay |
| 5 | Title-keyword gap view | Not started | 3 | D | New migration file. `v_brain_title_keyword_gap`: sku and comp-title tokens missing from the phase 1 title column. Exclude do-not-list from any 'suggest listing' column by leaving those rows flagged `excluded` | View file exists; do-not-list flag is in the select; phase 5 Done | Apply it; update product names; scrape titles |
| 6 | Own-demand view | Not started | 1 | D | New migration file. `v_brain_demand_own` from `analytics_daily` product_day units 30d and 90d plus own sold units. `ctr` is null with a comment that it is unwired. No external search volume | View file exists; ctr is null; phase 6 Done | Apply it; invent a search-trend source; add an index without a measured query |
| 7 | Ingest and void modes | Not started | 2, 3 | solo | Pure module or source-scan self-test (no Deno, no node: import). On `brain-ebay-pulse` only, add `mode:"comps_ingest"` and `mode:"comps_void"`. Admin JWT or the existing in-code auth. Parse pasted rows. Refuse any URL and refuse source `apify_sold` or `apify_1688`. Log lever `market_comp` via `brainLog.ts`. Void marks one import and does not delete other rows | node scripts/brain/33-market-intel-p7-selftest.mjs exits 0; README lists refusal reasons; phase 7 Done | Deploy; outbound HTTP; edit `brainPulseSensors.ts`; accept an Apify source |
| 8 | Phone paste screen | Not started | 3 | U | Add `js/admin/brain/marketIntel.js` only. Preview parsed rows, then call ingest. Large targets, 16px inputs, works at a phone width. Show the policy line that scrape and auto-reprice are off | node --check passes; the module does not import a scraper; phase 8 Done | Edit `brain.html`; call the live function; push |
| 9 | Mount the tab | Not started | 8 | solo | Add one script tag and one tab button on `pages/admin/brain.html` for market intel. If that file is missing, mark this phase Blocked on plan 10 | The tag exists and the button is in the mobile layout; phase 9 Done | Edit other tab modules; push; deploy |
| 10 | Apply, deploy, push (GATED: owner go) | Not started | 4, 5, 6, 7, 9 | solo | Auto applies the migrations, deploys `brain-ebay-pulse` with no new function, and pushes only this plan's SQL, the pulse file, `marketIntel.js`, and the `brain.html` mount. Record RLS and an unauthenticated 401 | Table live with admin-only select; function deployed; those files on main; phase 10 Done | Call eBay or Apify; turn on an actor; push unrelated files |
| 11 | Live paste evidence (GATED: owner go) | Not started | 10 | solo | Auto, owner go: paste one owned or already-exported comp row through the mode. No HTTP to eBay. Query the three views. Void that import. Record counts in `EVIDENCE.md` | Evidence shows the row, the three views, and the void; phase 11 Done | Scrape; reprice a listing; leave a test row if void failed |
| 12 | Feeds for plans 14, 16, and 19 | Not started | 11 | X | Write `FEEDS.md`: plan 14 may read the keyword gap as a draft input, plan 16 may read the position label as context, plan 19 may read demand as a note. Each line says propose-only and names `POLICY.md` | FEEDS.md exists and forbids auto-follow; phase 12 Done | Edit those plans' folders; change a price |
| 13 | Runbook | Not started | 12 | X | Write `RUNBOOK.md`: how to paste on a phone, which sources are allowed, how to void, and where evidence lives | Runbook exists and links POLICY.md and EVIDENCE.md; phase 13 Done | Deploy; schedule a crawl |
| 14 | Indexes + plan close | Not started | 13 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 14 Done | Mark Done with a gated phase open; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 3 comps tables | Phase 6 demand view | (wait) |
| Phase 4 price position | Phase 5 keyword gap | (wait) |

**Solo:** 1, 7, 9, 10, 11, 14
