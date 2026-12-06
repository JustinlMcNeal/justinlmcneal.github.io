# KK Brain image pipeline — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 13 and 14 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, spend, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Mark this plan Active only if plans 14 and 07 are Done. Read `update_item` and `update_item_group` in ebay-manage-listing, `buildImageUrlsFromProduct` (24-URL slice), product image columns, gallery columns, buckets in 20261104, `brain_act_log`, and whether `brainImageGap.ts`, `brain_settings`, `brain_experiments`, and `pages/admin/brain.html` exist. Count `[functions.*]` in config.toml. Write Phase 1 findings in the README. | Findings name columns, the 24 cap, buckets, and the function count; indexes Active; phase 1 Done | Call eBay or an image API; apply SQL; add a function; invent a shot-role column |
| 2 | Tool shortlist and budget | Not started | 1 | P | Write IMAGE-TOOLS.md. Classes only: manual upload ($0), Super-pool generator (heavy, off), separate-budget still tool (name and max cents required). State Higgsfield is plan 22 video, not this plan. Do not invent a vendor price. Record the shrug default: manual upload. | IMAGE-TOOLS.md exists and names the three classes with no invented price; phase 2 Done | Call a vendor; spend; turn on a generator |
| 3 | Image-gap view | Not started | 1 | D | Add one migration, next free prefix, creating `v_brain_image_gaps`: per product, missing primary / catalog / hover / variant preview, and active gallery count, plus `ebay_do_not_list` and `ebay_status`. Read-only on columns phase 1 named. Revoke anon/public. Grant authenticated SELECT. security_invoker if phase 1 found that pattern, else match the grant style phase 1 names. | File exists; the view selects only confirmed columns; phase 3 Done | Apply it; add a role column; call eBay |
| 4 | Staging tables and bucket SQL | Not started | 1 | D | Add one migration for `brain_image_originals` (insert-only for authenticated: no UPDATE/DELETE grant) and `brain_image_jobs` (status check proposed/approved/applied/reverted/rejected, role check lifestyle/scale/variant/other, before_urls and after_urls jsonb, tool, cost_cents, decision_id, act_log_id). RLS copied from 20261117_brain_act_log.sql. Document private bucket `product-image-staging` with admin read. Seed nothing that enables an act. | File exists; RLS matches the act-log shape; originals have no authenticated UPDATE; phase 4 Done | Apply it; upload bytes; make the bucket public |
| 5 | Truth-rules module | Not started | 2, 4 | F | Add `supabase/functions/_shared/brainImageRules.ts`. Refuse empty after-sets, sets longer than 24, a job whose note asks to recolor or resize, and logo/brand wording in the note. Require every original URL to remain listed in `before_urls`. No network. | File exists; deno check passes; phase 5 Done | Call eBay or a model; edit brain-safe-act |
| 6 | Gap detector module | Not started | 3 | F | Create or extend `supabase/functions/_shared/brainImageGap.ts`. Input is a gap-view row. Output is a propose-only gap (which confirmed field is missing, and a requested role left null). Never return imageUrls for eBay. If plan 14 already created the file, keep its exports and add this one. | File exists; deno check passes; phase 6 Done | Generate an image; edit brain-ebay-pulse; invent a column |
| 7 | Pulse gap scan | Not started | 6 | solo | Add `mode:"image_gap_scan"` on `brain-ebay-pulse` (admin JWT or x-cron-secret, same as existing cron auth). Light. Insert bell rows theme `image_gap`, propose_only, deduped per SKU per day. Skip `ebay_do_not_list`. Write a decision `proposed` when `brainLog.ts` exists; if it does not, stop Blocked on plan 05. | Mode exists; deno check passes; phase 7 Done | Deploy; call eBay; add a function; send push |
| 8 | Experiment window helper | Not started | 5 | F | Add `supabase/functions/_shared/brainImageExperiment.ts`. It builds an experiment payload: lever `image`, window 7 to 10 days, one open row per SKU. If plan 07's table is missing, the helper returns `blocked_no_experiments` and does not invent the table. No network except the Supabase client the caller passes. | File exists; deno check passes; phase 8 Done | Deploy; open two experiments; call eBay |
| 9 | Phone approval page | Not started | 4 | U | Add `pages/admin/image-approvals.html` and `js/admin/brainImageApprovals.js`. Load jobs the admin can select. Show before and after stacked under 720px and side by side at 720px or wider. Approve and Reject call nothing but a documented mode name (`image_decide`) that phase 11 will implement. Large tap targets. If `pages/admin/brain.html` exists, mount the same script there. | node --check passes; the page has Approve and Reject; phase 9 Done | Call eBay; push to main; edit adminNav.js |
| 10 | Bell deep link | Not started | 9 | solo | In `adminNav.js` only, theme `image_draft` opens the approval page. Do not attach this button to `stock_sync`. One-handed: the control is a link, not a marketplace call. | The theme handler exists and does not call brain-safe-act; phase 10 Done | Push to main; change stock_sync; send push |
| 11 | Apply and undo modes | Not started | 5, 8, 10 | solo | On `brain-safe-act` only, add `image_decide`, `image_preview`, `image_confirm`, and `image_undo`. Decide stores approved or rejected. Preview stores before_urls from the live GET path's current set without writing eBay (DB only). Confirm refuses unless `acts_enabled` and `ebay_image_set` are true, rules pass, do-not-list is false, and no second open experiment exists. Confirm calls `update_item` with imageUrls only (group: `update_item_group`). Undo sends `before_urls` the same way and refuses if the decision log write fails. Copy originals before the first apply. Flag default stays false in the seed file phase 13 applies; this code fails closed when the flag is missing. | deno check passes; refusal reasons are listed in the README; phase 11 Done | Deploy; invoke the function; send title, price, or ads; end a listing |
| 12 | Rule fixtures | Not started | 5, 8, 11 | F | Add a deno test next to the rules module: over-24 refuse, recolor note refuse, do-not-list skip, undo payload uses before_urls, missing settings fail closed. No network. | deno test for that file passes; phase 12 Done | Call eBay; deploy |
| 13 | Apply, deploy, and push (gated) | Not started | 7, 9, 10, 11, 12 | solo | Auto, owner go: confirm no new function, apply the two migrations, create the private bucket, deploy `brain-safe-act` and `brain-ebay-pulse`, and push only the approval page and the adminNav theme. Record 401 for an unauthenticated call and that the function count did not rise. | Migrations applied; both functions deployed; admin page pushed; count unchanged; phase 13 Done | Call eBay; run a generator; turn `ebay_image_set` on |
| 14 | One-SKU image smoke (gated) | Not started | 13 | solo | Auto, owner go: Justin names one single-SKU listing that is not do-not-list. With the flag off, confirm refuses. Turn the flag on, round-trip the current imageUrls, read them back, undo, read them back. If an `approved` job exists, apply that set only with his extra go, then undo. Write EVIDENCE.md with both act ids and URL counts. Turn the flag off again. No generator unless IMAGE-TOOLS.md names a tool and a max cents, and even then one image only. | Evidence shows refuse-when-off, apply, and undo on that one listing; flag off; phase 14 Done | Touch a second listing; change title or price; leave the flag on; call send-push-notification |
| 15 | Ops runbook | Not started | 14 | X | Write RUNBOOK.md: how to stage, approve on a phone, what the flag does, how undo restores URLs, where originals live, and that generators stay off until the tool file names one. Link EVIDENCE.md. | Runbook exists and links the evidence; phase 15 Done | Deploy; change live images |
| 16 | Indexes + plan close (solo) | Not started | 15 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row. | All four statuses are Done (date); phase 16 Done | Mark Done with an open gated phase; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 3 gap view | Phase 4 staging SQL | (wait) |
| Phase 5 truth rules | Phase 6 gap module | (wait) |

**Solo:** 1, 7, 10, 11, 13, 14, 16

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
