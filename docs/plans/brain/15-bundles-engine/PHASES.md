# KK Brain bundles engine — phases

**One phase per job.** Auto-chain off until promoted. Gated phases **10, 11**. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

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
| 1 | Promote + findings | Not started | - | solo | Mark indexes Active. Read ebay/01-bundles MATH, DISCOUNTS-AUDIT, and STOCK; virtualBundleChannelQty.ts; ebay-manage-listing actions create_item, create_offer, publish, get_volume_discount, update_volume_discount, create_volume_discount, withdraw. Record which ones exist and that none is a dry-run. Record whether brainLog.ts, brain_experiments, and brain_settings exist. Count [functions.*]. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README findings name the actions, the three locked prices, and the function count; indexes Active; phase 1 Done | Call eBay; edit ebay-manage-listing; deploy |
| 2 | Function-cap decision | Not started | 1 | P | Record extend brain-safe-act, no new function, verify_jwt false, usage class light, no new cron. | README has that note; phase 2 Done | Add a function block; deploy |
| 3 | Candidate SQL file | Not started | 2 | D | One migration: SECURITY INVOKER function brain_bundle_candidates. Rows are active products that are not ebay_do_not_list, not the three shipped 2-pack shells, with sellable qty from get_channel_sync_available_qty. Include component qty for live virtual rules when the component table is the one phase 1 named. Revoke anon and public. Grant execute to authenticated and service_role. No new table. | Migration file exists; no table is created; phase 3 Done | Apply it; invent a bundle table |
| 4 | Bundle math module | Not started | 2 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainBundleMath.ts. Pure function: profit after FVF 13.25% + $0.40, ad percent, one label (tiers from plan 13 phase 1 or profitPreview.js), and landed CPI. Clear only if profit >= $2 and profit beats two singles with two labels. No I/O. | node scripts/brain/15-bundles-engine-p4-selftest.mjs exits 0; the node self-test covers a below-$2 refusal and a two-label win; phase 4 Done | Call eBay; edit brain-safe-act |
| 5 | Bundle draft module | Not started | 3,4 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainBundleDraft.ts. Turn candidate rows into one proposal: either a buy-2 percent on an existing Beanies or Charms group, or a new pack. Refuse do-not-list components. Do not include Mix & match. No eBay client. | node scripts/brain/15-bundles-engine-p5-selftest.mjs exits 0; phase 5 Done | Call eBay; edit brain-safe-act |
| 6 | Discount preview, confirm, and undo | Not started | 5 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add brain-safe-act modes bundle_preview, bundle_confirm_discount, and bundle_undo_discount. Preview is DB-only and writes theme bundle_draft. Confirm calls update_volume_discount or create_volume_discount only, after settings fail-closed, one experiment, cap, and guard, and stores the previous percent. Undo writes that percent back. Log decision lever bundle_discount and an experiment. If brainLog.ts or brain_settings is missing, stop Blocked. | node scripts/brain/15-bundles-engine-p6-selftest.mjs exits 0; refusals have reasons; phase 6 Done | Deploy; invoke the function; call withdraw or publish |
| 7 | Create confirm, no auto-undo | Not started | 6 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add bundle_confirm_create. Qty is get_channel_sync_available_qty only. Calls create_item, create_offer, and publish only after the same checks. Decision lever new_bundle. Write an explicit no-undo note on the act row. Do not add a withdraw path. | node scripts/brain/15-bundles-engine-p7-selftest.mjs exits 0; the no-undo note is in the code comment and the README; phase 7 Done | Deploy; invoke it; end or withdraw a listing |
| 8 | Bell approve | Not started | 7 | solo | In adminNav.js, theme bundle_draft shows the math and Confirm. Discount acts get Undo. Create acts show "no undo" and no End button. Leave stock_sync and listing_draft behavior in place. | node syntax check passes; phase 8 Done | Call eBay from the browser; edit pulse files |
| 9 | Runbook | Not started | 8 | X | Write RUNBOOK.md: math bar, Mix & match left alone, undo only for discounts, never end a listing. Link it from the README. | RUNBOOK.md linked; phase 9 Done | Deploy |
| 10 | Apply and deploy (GATED: owner go) | Not started | 9 | solo | Auto applies the candidate function and deploys brain-safe-act only. Re-check function count. No live eBay call. | Migration applied; function deployed; phase 10 Done | Publish a listing; change a discount |
| 11 | Live smoke, one act (GATED: owner picks it) | Not started | 10 | solo | Default: Justin confirms one buy-2 percent change, Auto verifies with get_volume_discount, then undo restores the old percent. A create runs only if Justin names that SKU, and EVIDENCE.md states there is no undo. One target only. | EVIDENCE.md has the act id and the before/after percent or the new listing id; phase 11 Done | End a listing; touch a second offer; expand Mix & match |
| 12 | Indexes + plan close | Not started | 11 | solo | Confirm phases 1-11 Done. Set Status Done (date) on this README, both plan indexes, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four say Done (date); phase 12 Done | Mark Done with no evidence |

## Suggested three-chat set

After phase 2: chat 1 phase 3, chat 2 phase 4. Phase 5 waits on both.

**Solo:** 1, 6, 7, 8, 10, 11, 12
