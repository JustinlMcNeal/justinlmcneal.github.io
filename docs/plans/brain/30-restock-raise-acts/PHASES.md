# KK Brain restock raise acts — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 12, 13, and 14 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Mark this plan Active only if plans 04, 09, and 13 are Done and `brain_settings` exists. Read the `raise_not_allowed` branch, the sync call, `processEbayQuantityPatches`, `ENDED_STATUSES`, `ebay_do_not_list`, `inventory_received_at`, and whether `site_only_backorder` exists. Write Phase 1 findings. Count `[functions.*]`. On promote set Auto-chain on and leave Auto-run-gated unchanged. | Findings name the sync modes, the undo helper, and that no tracking column exists; indexes Active; phase 1 Done | Call eBay; apply SQL; add a function; flip a flag on |
| 2 | Raise candidate view | Not started | 1 | D | Add one migration creating `v_brain_qty_raise_candidates` from `v_inventory_channel_sync_candidates` joined to products: active listing, sellable greater than eBay qty, `ebay_do_not_list` false. Exclude ended statuses phase 1 listed. Include virtual-bundle rows the view already exposes. Revoke anon/public. Grant authenticated SELECT. Do not add a table. | File exists; the view does not reference a column phase 1 said was missing; phase 2 Done | Apply it; include do-not-list rows; call eBay |
| 3 | Act-flag seed file | Not started | 1 | D | Add one migration that updates the `brain_settings` singleton: `act_type_enabled.ebay_qty_raise` false and `ebay_relist` false, plus daily cap keys copied from the existing `ebay_qty_lower` cap. Do not set `acts_enabled` false. If the singleton shape differs from plan 09, match Phase 1 findings. | File sets both new flags false and does not turn the kill switch off; phase 3 Done | Apply it; set either flag true |
| 4 | Raise and relist rules | Not started | 1 | F | Pure module or source-scan self-test (no Deno, no node: import). Add `supabase/functions/_shared/brainQtyRaise.ts`. Pure: raise when sellable is greater than live and the listing is active; relist_proposal when status is ended; refuse when do-not-list, when backorder is true and the column exists, when live deduction is off, or when sellable is unknown. Target qty equals sellable. No network. | File exists; node scripts/brain/30-restock-raise-acts-p4-selftest.mjs exits 0; phase 4 Done | Call eBay or the relist functions; edit brain-safe-act |
| 5 | Unreceived parcel mismatch | Not started | 1 | F | Pure module or source-scan self-test (no Deno, no node: import). Add `supabase/functions/_shared/brainParcelReceiveGap.ts`. Input rows are `parcel_imports` with status approved, `inventory_received_at` null, and `approved_at` older than 2 days. Output is a propose-only bell payload. If a view `v_brain_parcel_receive_gap` exists (plan 31), prefer delivered-and-not-received. If it does not, use the approved-and-not-received rule. No carrier API. | File exists; node scripts/brain/30-restock-raise-acts-p5-selftest.mjs exits 0; phase 5 Done | Call a carrier or Baestao; edit brain-ebay-pulse; receive stock |
| 6 | Raise preview, confirm, undo | Not started | 4, 5 | solo | Pure module or source-scan self-test (no Deno, no node: import). On `brain-safe-act` only, add `raise_preview`, `raise_confirm`, `raise_undo`, and `relist_preview`. Preview is DB-only and writes theme `qty_raise` with before and after. Confirm re-checks rules, kill switch, `ebay_qty_raise`, and the daily cap, then calls `sync-ebay-inventory-quantity` for one variant (variation child path when phase 1 says so). Undo uses `processEbayQuantityPatches` back to `before_qty` and refuses when live qty changed. `relist_preview` never calls `relist-ebay-from-product`. The old lower confirm still returns `raise_not_allowed`. Fail closed if settings are unreadable. Log a decision or do not write. | node scripts/brain/30-restock-raise-acts-p6-selftest.mjs exits 0; README lists refusal codes; phase 6 Done | Deploy; invoke the function; turn a flag on; relist |
| 7 | Phone raise page | Not started | 4 | U | Add `pages/admin/qty-raise.html` and `js/admin/brainQtyRaise.js`. Show before qty, after qty, Confirm, and Undo with large buttons. Calls use the mode names from phase 6 and do not run until those modes exist. If `pages/admin/brain.html` exists, mount the same script. | node --check passes; the page shows before and after; phase 7 Done | Push to main; edit adminNav.js; call eBay |
| 8 | Bell confirm | Not started | 7 | solo | In `adminNav.js` only, theme `qty_raise` links to the raise page. Leave `stock_sync` on the lower Confirm. | The new theme exists and stock_sync is unchanged; phase 8 Done | Push to main; send push; call brain-safe-act from the nav file |
| 9 | Pulse raise scan | Not started | 5, 6 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add `mode:"qty_raise_scan"` on `brain-ebay-pulse`. Light. Insert `qty_raise` and `parcel_not_received` bell rows, propose_only, deduped per day. Skip do-not-list. Write a decision when `brainLog.ts` exists. | Mode exists; node scripts/brain/30-restock-raise-acts-p9-selftest.mjs exits 0; phase 9 Done | Deploy; call eBay; add a function |
| 10 | Phone confirm script | Not started | 7 | X | Write PHONE.md: one hand, open the bell, open the raise page, read before and after, Confirm, then Undo. Say the smoke in phase 13 follows this script. | PHONE.md exists and names the page; phase 10 Done | Push; call eBay |
| 11 | Rule fixtures | Not started | 4, 5, 6 | F | Pure module or source-scan self-test (no Deno, no node: import). Node self-test (no Deno): do-not-list refuses, ended becomes relist_proposal not a raise, target never exceeds sellable, approved-import gap uses 2 days, missing settings fail closed. No network. | node scripts/brain/30-restock-raise-acts-p11-selftest.mjs exits 0; phase 11 Done | Call eBay; deploy |
| 12 | Apply, deploy, and push (gated) | Not started | 2, 3, 6, 8, 9, 11 | solo | Auto, owner go: confirm no new function, apply the view and the flag seed (both flags false), deploy `brain-safe-act` and `brain-ebay-pulse`, push only the raise page and the `qty_raise` nav link. Record 401 and an unchanged function count. | Applied; deployed; pushed; flags still false; phase 12 Done | Raise a listing; relist; turn a flag on |
| 13 | One-listing raise smoke (gated) | Not started | 10, 12 | solo | Auto, owner go, following PHONE.md: Justin names one active listing where sellable is greater than eBay qty, not do-not-list, not backorder. Flag off refuses. Turn `ebay_qty_raise` on, preview, confirm, read live qty, undo, read live qty. Also preview one do-not-list SKU and one ended listing and show refusal or relist_proposal with no relist call. Write EVIDENCE.md. Turn `ebay_qty_raise` off. Leave `ebay_relist` false. | Evidence shows refuse, raise, undo, and no relist call; both flags off; phase 13 Done | Touch a second raise; call relist-ebay-from-product; leave the flag on |
| 14 | Mismatch bell evidence (gated) | Not started | 13 | solo | Auto, owner go: query approved imports with `inventory_received_at` null. If one is older than 2 days, insert one `parcel_not_received` bell and record its id. If none, write "no live mismatch" in EVIDENCE.md and do not invent a parcel. | Evidence states the query result and either one bell id or no live mismatch; phase 14 Done | Receive stock; call a carrier; fake a row |
| 15 | Ops runbook | Not started | 13, 14 | X | Write RUNBOOK.md: raise vs lower, undo, flags off, relist stays a proposal, what `parcel_not_received` means, phone steps. Link PHONE.md and EVIDENCE.md. | Runbook exists and links the evidence; phase 15 Done | Deploy; change live qty |
| 16 | Indexes + plan close (solo) | Not started | 15 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 16 Done | Mark Done with an open gated phase; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 raise view | Phase 3 flag seed | (wait) |
| Phase 4 raise rules | Phase 5 mismatch module | (wait) |

**Solo:** 1, 6, 8, 9, 12, 13, 14, 16

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
