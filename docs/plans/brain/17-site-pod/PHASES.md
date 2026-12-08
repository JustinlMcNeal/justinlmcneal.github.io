# KK Brain site pod — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. Same letter, Depends met, different files. `solo` runs alone.

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code in a new file |
| `U` | Admin UI |
| `X` | Docs |
| `solo` | Shared pulse, relist, qty, or close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Mark this plan Active only if 06 and 10 are Done. Read profit view, promotions, reviews, CTA tables, pulse theme union, function-cap notes, and backorder copy. Write Phase 1 findings in the README: profit filter, cost column name, products.id type, direct15 present or absent, confirmation that site_only_backorder is missing, deployed function count if a read-only list is available On promote set Auto-chain on and leave Auto-run-gated unchanged. | Findings section exists; Active only when 06 and 10 are Done | Change code; call marketplaces; apply SQL; create a function |
| 2 | Site sensor module | Not started | 1 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainSiteSensors.ts exporting runSiteSensors. Light, read-only, proposeOnly. Themes site_profit, site_coupon, site_review, site_cta. Include fire-sale candidates, backorder parcel pings, and 15% CTA copy notes. Missing site_only_backorder column returns no backorder items and does not throw | File exports runSiteSensors; node scripts/brain/17-site-pod-p2-selftest.mjs exits 0 | Deploy; write tables; edit brain-ebay-pulse or brainPulseSensors.ts |
| 3 | Wire site sensors into Pulse | Not started | 2 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add the four themes to PulseItem in brainPulseUtils.ts. Call runSiteSensors from runAllSensors in brainPulseSensors.ts | node scripts/brain/17-site-pod-p3-selftest.mjs exits 0 on both files; theme union includes the four site themes | Deploy; change eBay sensor behavior; send email |
| 4 | Backorder flag migration file | Not started | 1 | D | Add one migration: products.site_only_backorder boolean not null default false, plus a column comment. No new table | Migration file exists; rg shows the column; file is not applied | Apply it; add a second flag; edit RLS on unrelated tables |
| 5 | Backorder guard helper | Not started | 4 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/siteBackorderGuard.ts. Fail closed when the flag cannot be read. True means refuse relist and refuse qty raise. Lower toward 0 stays allowed. Never end a listing | node scripts/brain/17-site-pod-p5-selftest.mjs exits 0; refusals are explicit | Wire it yet; call eBay or Amazon |
| 6 | Wire guard into relist and qty | Not started | 5 | solo | Pure module or source-scan self-test (no Deno, no node: import). Call the helper beside existing ebay_do_not_list refuses in ebayRelistFromProduct.ts, the eBay qty push, and the Amazon qty/listing push. Phase 1 names the exact files | Those three paths call the helper; node scripts/brain/17-site-pod-p6-selftest.mjs exits 0 | Deploy; end listings; edit virtualBundleChannelQty.ts |
| 7 | Fire-sale and flag modes | Not started | 3,6 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add admin-only modes on brain-ebay-pulse: site_fire_sale_preview, site_fire_sale_confirm, site_fire_sale_undo, site_backorder_flag. Confirm inserts one product-scoped promotions row and a decision row. Undo sets is_active false. Flag-on refuses while eBay or Amazon is active. Kill switch and caps fail closed | node scripts/brain/17-site-pod-p7-selftest.mjs exits 0; modes refuse without admin JWT; no eBay markdown path | Deploy; call Stripe; create direct15; send email or push |
| 8 | Brain Site panel | Not started | 7 | U | Add js/admin/brainSite.js and a Site mount in pages/admin/brain.html. Preview, confirm, undo, and flag actions call the new modes. Plain refusal text. Also change the storefront backorder wait copy from 3-4 weeks to the locked 4-6 weeks: `KK_BACKORDER_WEEKS` in js/shared/kkAvailableStock.js and any other storefront or admin text that says 3-4 weeks (rg for it) | node --check passes; brain.html contains the Site mount; rg finds no remaining 3-4 week backorder copy and the constant reads 4-6 | Edit adminNav.js; commit; push; call live APIs |
| 9 | Apply column and redeploy (GATED) | Not started | 4,6,7,8 | solo | Auto, owner go: apply the column, redeploy brain-ebay-pulse and the already-deployed functions phase 6 changed. Unauthenticated pulse POST returns 401. Deployed function count does not rise. Commit and push only the phase 8 backorder copy change (storefront goes live on push) | Column visible in information_schema; 401 confirmed; count unchanged; live site shows 4-6 weeks | Run a fire sale; create a new function |
| 10 | Live site smoke (GATED) | Not started | 9 | solo | Auto and Justin: one fire sale on a site SKU he picks, then undo. One flag on a SKU with no active eBay or Amazon listing, then clear it. Record ids in the README | Promo created and deactivated; flag set and cleared; no marketplace qty change | Touch a second SKU; end a listing; send SMS |
| 11 | Site runbook | Not started | 10 | X | Write docs/ops/brain-site-pod.md: sensors, flag, fire sale, CTA propose-only, SMS left off. Link it from the README | File exists and the README links it | Change runtime code |
| 12 | Indexes + plan close (solo) | Not started | 11 | solo | Confirm phases 1-11 Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses Done | Start plan 18 or 19 code |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| 2 site sensors | 4 migration file | (wait) 5 guard helper after 4 |

**Solo:** 1, 3, 6, 7, 9, 10, 12.
