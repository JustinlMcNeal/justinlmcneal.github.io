# KK Brain CTA and insert experiments — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 10, 11, and 12 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never print a label, create a promotion, apply SQL, deploy, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Require plans 17 and 07 Done. Record the `label_type` check (`review_cta`, `channel_cta` only), the hardcoded `direct15` URL in `labelPrint.js`, `orders` column `coupon_code_used`, and that no scan-to-order foreign key exists. Record whether a seed row for code `direct15` exists in repo SQL. Record the `[functions.*]` count. Mark indexes Active On promote set Auto-chain on and leave Auto-run-gated unchanged. | README has Phase 1 findings; indexes Active; phase 1 Done | Promote if 17 or 07 is not Done; edit `labelPrint.js`; create a promotion; call an API |
| 2 | Attribution contract | Not started | 1 | P | Write `ATTRIBUTION.md`. Scans are counts by `label_type` and week. Purchases are `coupon_code_used` in that window. A token is not a purchase. `channel_cta` means `direct15` until a test row names another code. State that `promotions.usage_count` is an aggregate, not a per-scan fact | ATTRIBUTION.md exists and forbids a fake join; phase 2 Done | Invent a scan-to-order key; change print files |
| 3 | Weekly funnel view | Not started | 2 | D | One migration. `v_brain_cta_weekly` counts prints, links, and scans by week and `label_type` from `cta_label_prints`, `cta_label_links`, and `cta_label_scans`. Do not add a label type. Grant select to authenticated and service_role. Revoke anon | View file exists; the check constraint is untouched; phase 3 Done | Apply it; alter `label_type`; store IP |
| 4 | Purchase cohort view | Not started | 2 | D | One migration. `v_brain_cta_purchases` counts orders by `coupon_code_used` and week for codes named in the contract (`direct15` plus any code stored later on a test). Comment says cohort, not per-scan identity | View file exists; comment states cohort; phase 4 Done | Apply it; join scans to orders by guessing; write orders |
| 5 | CTA test table | Not started | 2 | D | One migration. `brain_cta_tests`: one open row (partial unique where status is proposed or active), lever check offer / insert_copy / qr_placement, hypothesis, window_days default 28, change_text, offer_code, status, outcome. RLS copied from `20261117_brain_act_log.sql` | File exists; a second open row would violate the index; phase 5 Done | Apply it; insert into `brain_experiments`; use a fake product SKU |
| 6 | Proposal module | Not started | 2 | F | Pure module or source-scan self-test (no Deno, no node: import). Add `_shared/brainCtaProposal.ts`. Pure functions. Refuse a second lever while one test is open. Refuse any payload that names `labelPrint.js` or a promotion insert. Default lever `offer`, control `direct15`, window 28. the node self-test exits 0, including the refusal | node scripts/brain/34-cta-ab-rotation-p6-selftest.mjs exits 0; the refusal test passes; phase 6 Done | Import the browser print file; call a network; edit the pulse index |
| 7 | Propose and close modes | Not started | 5, 6 | solo | Pure module or source-scan self-test (no Deno, no node: import). On `brain-ebay-pulse` only, add `mode:"cta_propose"` and `mode:"cta_close"`. Admin JWT. Propose writes one decision, lever `cta_offer`, sku `shop`, platform `site`, usage_class light. Close sets keep, revert, or inconclusive from the two views and does not change print files| node scripts/brain/34-cta-ab-rotation-p7-selftest.mjs exits 0; README says revert is a note for the next hand print; phase 7 Done | Deploy; create a promotion; edit `labelPrint.js`; send SMS |
| 8 | Phone results screen | Not started | 3, 4, 5 | U | Add `js/admin/brain/cta.js` only. Show weekly prints, scans, and coupon counts, plus the open test. Buttons propose one lever. 16px inputs, large targets. Empty state names this plan if the views are not applied yet | node --check passes; the file does not write promotions; phase 8 Done | Edit `brain.html`; push; print a label |
| 9 | Mount the tab | Not started | 8 | solo | Add one script tag and one tab on `pages/admin/brain.html`. If the file is missing, Blocked on plan 10 | Tag and button exist in the phone layout; phase 9 Done | Edit `labelPrint.js` or other tab modules; push |
| 10 | Apply, deploy, push (GATED: owner go) | Not started | 7, 9 | solo | Auto applies the three migrations, deploys `brain-ebay-pulse` with no new function, and pushes only this plan's files plus the `brain.html` mount. Record RLS and an unauthenticated 401 | Views and table live; function deployed; phase 10 Done | Create a promotion; change a print asset; call eBay |
| 11 | Live count evidence (GATED: owner go) | Not started | 10 | solo | Auto, read-only: query the two views for the last 30 days and write counts to `EVIDENCE.md`. Zero is a valid count. Record that `labelPrint.js` on main still contains `direct15` | EVIDENCE.md has the counts and the direct15 line; phase 11 Done | Print a label; insert a promotion; send a message |
| 12 | Preview does not print (GATED: owner go) | Not started | 11 | solo | Auto calls `cta_propose` once. Confirm one `brain_cta_tests` row, one decision row, and no new `promotions` row. Confirm `labelPrint.js` and `imgs/packing-label.png` are unchanged. Record that in `EVIDENCE.md` | Evidence shows one proposed test and unchanged print files; phase 12 Done | Mark the test active; change insert art; start a second lever |
| 13 | Runbook | Not started | 12 | X | Write `RUNBOOK.md`: how Justin swaps an insert or a QR card by hand, how he marks a test active, how to read cohort vs scans, and the phone path. Link `ATTRIBUTION.md` | Runbook exists and says the Brain does not print; phase 13 Done | Edit print files; deploy |
| 14 | Indexes + plan close | Not started | 13 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 14 Done | Mark Done if print files changed; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 3 funnel view | Phase 4 purchase view | Phase 5 test table |
| Phase 6 proposal module | (wait) | (wait) |

**Solo:** 1, 7, 9, 10, 11, 12, 14
