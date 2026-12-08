# KK Brain listing acts — phases

**One phase per job.** Auto-chain off until promoted. Gated phases **11, 12** (deploy, then one live write and undo). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs |
| `solo` | Shared files, live steps, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | - | solo | Mark indexes Active. Read ebay-manage-listing actions update_item, get_item, update_item_group, withdraw, and delete_item. Record that update_item has no preview flag and PUTs the inventory item. Record brain_act_log's qty columns, the do-not-list fail-open helper, and whether brainLog.ts, brain_experiments, and brain_settings exist. Count [functions.*] in config.toml. Note imageUrls on update_item and that the cache has no title column. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README Phase 1 findings cover the PUT, the missing preview flag, the function count, and the absent plan 05/07/09 files if still absent; indexes Active; phase 1 Done | Call eBay; edit ebay-manage-listing; deploy |
| 2 | Function-cap decision | Not started | 1 | P | Record extend-brain-safe-act, no new function, verify_jwt false, usage class light for the act path and heavy for any future model draft (not built here). | README states that decision and the function count; phase 2 Done | Add a config.toml block; deploy |
| 3 | Act-log text columns | Not started | 2 | D | Migration adds nullable before_text, after_text, and lever on brain_act_log if not exists. Do not change the status check. RLS and grants stay as in 20261117_brain_act_log.sql. | Migration file exists; no other table is altered; phase 3 Done | Apply it; store titles in the error column |
| 4 | Listing guard module | Not started | 2 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainListingGuard.ts. Fail closed on do-not-list lookup errors. Refuse do-not-list SKUs, deny-list wording from DO-NOT-LIST.md, and any call whose action is withdraw, delete_item, delete_offer, or delete_item_group. One lever argument. No eBay client. | File exists; node scripts/brain/14-listing-acts-p4-selftest.mjs exits 0; phase 4 Done | Call eBay; edit brain-safe-act |
| 5 | Text draft module | Not started | 2 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainListingDraft.ts. Build one draft (title or description or aspects) from product fields phase 1 names. No model call. No imageUrls. No eBay client. | File exists; node scripts/brain/14-listing-acts-p5-selftest.mjs exits 0; phase 5 Done | Call a model or eBay; edit brain-safe-act |
| 6 | Image-gap proposal module | Not started | 5 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainImageGap.ts. From DB image columns phase 1 names, return a propose-only gap (missing catalog or primary image). Never return imageUrls to send. If no image column was confirmed, return a gap note that says the gallery is unknown, and do not invent a column. | File exists; node scripts/brain/14-listing-acts-p6-selftest.mjs exits 0; phase 6 Done | Call eBay; generate an image; edit brain-safe-act |
| 7 | Preview and confirm modes | Not started | 3,4,6 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add brain-safe-act modes listing_preview and listing_confirm. Preview is DB-only and writes a previewed act row plus a listing_draft bell row. Confirm re-checks guard, settings (fail closed), one open experiment, and cap, then calls update_item with the one text field only. Log before_text and after_text, decision, and experiment. Refuse imageUrls. Refuse end-listing actions. If brain_settings or brainLog.ts is missing, stop Blocked. Do not create them. | Code written; node scripts/brain/14-listing-acts-p7-selftest.mjs exits 0; refusals return a reason; phase 7 Done | Deploy; invoke the function; send imageUrls; end a listing |
| 8 | Undo mode | Not started | 7 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add listing_undo. Allow only an applied text act under 7 days whose live text still equals after_text, settings and cap still allow it, and the SKU is still not do-not-list. PUT the saved before_text. New act row with undo_of. | Code written; node scripts/brain/14-listing-acts-p8-selftest.mjs exits 0; phase 8 Done | Deploy; invoke the function; undo by ending the listing |
| 9 | Bell diff and confirm | Not started | 8 | solo | In adminNav.js, theme listing_draft shows before and after, then Confirm change, then Undo on applied text acts. Image-gap rows have no Apply. Keep stock_sync Confirm as it is. Escape text. | node syntax check passes; stock_sync path still present; phase 9 Done | Call eBay from the browser; edit brain-safe-act or pulse files |
| 10 | Runbook | Not started | 9 | X | Write RUNBOOK.md: one lever, confirm, undo, images parked, kill switch fail-closed. Link it from the README. | RUNBOOK.md exists and is linked; phase 10 Done | Deploy |
| 11 | Apply and deploy (GATED: owner go) | Not started | 10 | solo | Auto applies the text-column migration and deploys brain-safe-act only. Re-check function count. Unauthenticated call fails closed. No live listing write. | Migration applied; function deployed; no new function; phase 11 Done | Run a live update_item; end a listing |
| 12 | Live smoke on one listing (GATED: owner picks it) | Not started | 11 | solo | Justin picks one eligible SKU and one lever. Preview, confirm, verify the live text, undo, verify the old text. Record both act ids in EVIDENCE.md. | Both directions verified on that one listing; phase 12 Done | Touch a second listing; change images; change price or ads |
| 13 | Indexes + plan close | Not started | 12 | solo | Confirm phases 1-12 Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four say Done (date); phase 13 Done | Mark Done if the smoke was skipped |

## Suggested three-chat set

After phase 2: chat 1 phase 3, chat 2 phase 4, chat 3 phase 5. Phase 6 starts only after phase 5.

**Solo:** 1, 7, 8, 9, 11, 12, 13
