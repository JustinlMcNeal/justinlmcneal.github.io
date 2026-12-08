# KK Brain listing creation pipeline — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 12, 13, 14 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, or call eBay.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Require plans 14, 15, and 27 Done (brainPolicy.ts must exist). Mark indexes Active. Read ebay-manage-listing actions create_item, create_offer, publish, discard_draft, delete_item; ebayRelistFromProduct.ts; ebayListingPublishUtils.ts; products columns code, unit_cost, weight_g, ebay_status, ebay_do_not_list, image urls; product_gallery_images; inventory_bundle_rules. Record whether brainPriceFloor.ts exists. Pick undo action for a draft. Count function entry files. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README Phase 1 findings name the undo action, the cost columns, and whether the floor file exists; indexes Active; phase 1 Done | Promote if 14, 15, or 27 is not Done; call eBay; edit ebay-manage-listing |
| 2 | Channel and cap decision | Not started | 1 | P | Write the README note: no new function, modes on brain-safe-act, act type listing_create seeded off until phase 13 passes, preview makes no eBay call, publish is a separate confirm, site needs no new API. | README states those locks and usage class light; phase 2 Done | Add a function block; deploy |
| 3 | Intake checklist | Not started | 1 | P | Write INTAKE.md: SKU required, landed cost required, image order, bundle rule, do-not-list refuses eBay and allows site, backorder refuses eBay and Amazon, missing floor file refuses the price. | INTAKE.md exists; phase 3 Done | Invent a floor percent; call eBay |
| 4 | Later-channel packs | Not started | 1 | P | Write PACKS.md for Amazon and TikTok: list-everywhere later, no API in this plan, disabled until plans 21 and 23. State Etsy is banned and in-person is never. | PACKS.md exists and names no client call; phase 4 Done | Add an amazon-* call; scrape |
| 5 | Coverage view | Not started | 2 | D | One migration: v_brain_listing_coverage, security_invoker, one row per product code with site_listed, ebay_status, amazon_listed (only a column phase 1 named, else false), tiktok_listed false. Skip nothing: do-not-list rows appear with ebay_blocked true. Revoke anon and public. Grant SELECT to authenticated and service_role. | File exists; tiktok is false; no anon grant; phase 5 Done | Apply it; create a listing |
| 6 | Draft builder | Not started | 3, 5 | F | Pure module or source-scan self-test (no Deno, no node: import). Add _shared/brainListingDraft.ts. Pure except Supabase reads. Require code and landed cost. Price only by calling brainPriceFloor.ts. If that file is missing, return price_refused. Call brainPolicy.ts. Attach bundle variants only from the table phase 1 named. Image order as in INTAKE.md. No fetch to eBay. | node scripts/brain/28-listing-creation-pipeline-p6-selftest.mjs exits 0; a missing floor returns price_refused; phase 6 Done | Call create_item; edit ebay-manage-listing; copy a fee percent into this file |
| 7 | Preview mode | Not started | 6 | solo | Pure module or source-scan self-test (no Deno, no node: import). On brain-safe-act add listing_create_preview. Admin JWT. DB only: decision status proposed, bell theme listing_create severity action, before/after in the payload, no buyer data. Refuse do-not-list for the eBay channel. Do not call eBay. Act type stays off for confirm. | node scripts/brain/28-listing-creation-pipeline-p7-selftest.mjs exits 0; preview has no eBay client import; phase 7 Done | Deploy; call create_item; enable the act type |
| 8 | Confirm and undo modes | Not started | 7 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add listing_create_confirm and listing_create_undo. Confirm re-checks policy, kill switch, caps, landed cost, and the floor, then calls create_item and create_offer and does not publish. Undo calls the draft-removing action phase 1 named. Both write a decision. Refuse if settings are unreadable. | node scripts/brain/28-listing-creation-pipeline-p8-selftest.mjs exits 0; publish is not called from confirm; phase 8 Done | Deploy; invoke the function; call withdraw |
| 9 | Publish mode | Not started | 8 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add listing_create_publish. It refuses while the act type flag is off. It re-checks the guard, then calls publish on the offer from the confirm row. It does not call withdraw. The decision note says undo after publish is human. | node scripts/brain/28-listing-creation-pipeline-p9-selftest.mjs exits 0; withdraw is absent from this mode; phase 9 Done | Deploy; publish a listing; end a listing |
| 10 | Phone draft panel | Not started | 7 | U | Add js/admin/products/listingDraft.js. Stacked layout, large Preview and Confirm, coverage line from the view. It calls the safe-act modes. It does not edit products.html yet. | node --check passes; phase 10 Done | Edit products.html; call eBay from the browser; push |
| 11 | Mount on products page | Not started | 10 | solo | Add a script tag and a mount point on pages/admin/products.html. Do not restyle the catalog. Do not push. Note that a push of this file goes live. | The mount exists; the catalog markup is otherwise unchanged; phase 11 Done | Push to main; edit adminNav.js |
| 12 | Apply and deploy (GATED: owner go) | Not started | 5, 9, 11 | solo | Auto applies the coverage migration and deploys brain-safe-act. Function count does not rise. Unauthenticated POST returns 401. Push products.html only if this go says the page ships. Act type stays off. | View live; function deployed; flag still off; phase 12 Done | Create a listing; turn the flag on yet |
| 13 | Draft smoke and undo (GATED: owner go) | Not started | 12 | solo | Justin picks one in-stock SKU that is not do-not-list and has landed cost. Auto turns the act type on for this smoke, runs preview, confirm, a read-back that the offer is draft, undo, and a read-back that the draft is gone. Record ids in EVIDENCE.md. If brainPriceFloor.ts is missing, stop and leave the phase Not started. | Evidence shows create and undo on that one SKU; phase 13 Done | Publish; touch a second SKU; relist a do-not-list code |
| 14 | Publish one SKU (GATED: owner go) | Not started | 13 | solo | Justin picks one SKU, which may be the same one. Auto runs listing_create_publish once. Record the listing id and the decision id. Do not withdraw. | EVIDENCE.md has the listing id; phase 14 Done | Publish a second SKU; call withdraw; list a backorder SKU |
| 15 | Ops runbook | Not started | 14 | X | Write RUNBOOK.md: phone steps for preview, confirm, undo, and publish; coverage report; refusals for cost, floor, do-not-list, and backorder; human withdraw after publish. Link EVIDENCE.md and PACKS.md. | RUNBOOK.md exists and is linked; phase 15 Done | Deploy; publish another SKU |
| 16 | Indexes + plan close (solo) | Not started | 15 | solo | Confirm phases 1-15 are Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 16 Done | Mark Done if the publish smoke was skipped; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 cap decision | Phase 3 intake | Phase 4 packs |

**Solo:** 1, 7, 8, 9, 11, 12, 13, 14, 16. Phases 7-9 all edit brain-safe-act, so they stay sequential.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
