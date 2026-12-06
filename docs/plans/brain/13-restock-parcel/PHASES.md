# KK Brain restock and parcel — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Gated phases **8, 9** (apply, deploy, one live bell write). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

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
| 1 | Promote + findings | Not started | - | solo | Mark this plan Active in the plan README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Read parcelPlanMath.js, parcel_planner_restock_suggestions in 20261115_parcel_plan_items.sql, get_channel_sync_available_qty, inventory_bundle_rules, v_order_summary_plus, brain_notifications RLS, and brainPulseUtils buildNotificationRows. Record the profit date column, label-cost tiers from profitPreview.js, whether a season or backorder column exists, and whether brainLog.ts and brain_sku_scores exist. Count [functions.*] in supabase/config.toml. | README has a Phase 1 findings section with those names and the function count; indexes Active; phase 1 Done | Change code; apply SQL; call eBay, Amazon, TikTok, or a supplier |
| 2 | Function-cap decision | Not started | 1 | P | Write the extend-not-add decision into the README: restock runs inside the existing pulse, no new function, verify_jwt stays false, in-code auth stays. Class the job light. | README states extend brain-ebay-pulse, function count, and usage class light; phase 2 Done | Add a function block; deploy |
| 3 | Days-of-cover SQL file | Not started | 2 | D | Add one migration that creates brain_restock_cover (do not replace parcel_planner_restock_suggestions). 30d units primary, 90d per-day only when 30d units are 0. Sellable from get_channel_sync_available_qty. Skip ebay_do_not_list and live virtual parents. Include last-30d sum of v_order_summary_plus.profit_cents using the date column from phase 1. RLS style is a SECURITY INVOKER function, revoke anon and public, grant authenticated and service_role. create or replace. | Migration file exists; old restock function's signature is unchanged; phase 3 Done | Apply it; drop the old function; invent a backorder column |
| 4 | Proposal math module | Not started | 2 | F | Add supabase/functions/_shared/parcelProposal.ts. Pure functions: charged weight, hard cap 8500 g physical or charged, soft cap min($500, half of 30d profit) with empty result when profit is missing or negative, $50 trial reserve for 2-4 empty slots, 25% themed share in the holiday windows from the README, fill by expected profit per charged gram while profit stays positive. Reuse phase 1 label tiers and the ¥300 / ¥55 / 1.25 fallbacks. No I/O. | File exists; deno check on that file passes; a tiny deno test covers over-cap refusal and the $0-profit empty case; phase 4 Done | Call an API; edit brain-ebay-pulse/index.ts; order anything |
| 5 | Pulse sensor and bell payload | Not started | 3,4 | solo | Add theme restock to the PulseItem union. Extend buildNotificationRows so payload keeps proposal lines and a same-site Parcel Planner url. Add sensorRestockParcel to runAllSensors: read brain_restock_cover, run parcelProposal, one action item, proposeOnly true, id restock-parcel. Skip do-not-list. When brain_sku_scores exists, break ties toward a higher overall score. Write one decision via brainLog.ts (lever restock_parcel, status proposed, usage_class light). If brainLog.ts is missing, stop Blocked on plan 05. Do not create it. | Code written; deno check passes on the touched shared files; payload shape is described in the README; phase 5 Done | Deploy; send email; call a marketplace; edit adminNav.js or brain-safe-act |
| 6 | Parcel Planner read-only panel | Not started | 5 | U | In parcelPlanner.js, show the latest restock bell row: lines, qty, landed, expected profit, weight, cash, trial slots, and the refusal reason if the proposal is empty. State that Brain does not order. Keep the existing suggestion list working. | Code written; node syntax check passes; the old suggestion list still renders; phase 6 Done | Add an Order or checkout button; call a supplier; edit pulse files |
| 7 | Runbook | Not started | 6 | X | Write RUNBOOK.md in this folder: how to read the bell item, the caps, the empty-profit case, and that Justin orders by hand outside Brain. | RUNBOOK.md exists and links from the README; phase 7 Done | Deploy; change caps in code |
| 8 | Apply SQL and deploy pulse (GATED: owner go) | Not started | 7 | solo | Auto applies the phase 3 migration and deploys brain-ebay-pulse only. Re-check the function count first. Do not add a function. Do not run a live store yet. Confirm an unauthenticated call still fails closed. | Migration applied; function deployed; no new function; phase 8 Done | Post the bell item; call eBay or a supplier; send email |
| 9 | Live proposal evidence (GATED: owner go) | Not started | 8 | solo | Auto runs one preview or dry run, then one store. Record the bell row in EVIDENCE.md: weight <= 8.5 kg, cash <= both soft caps, trial reserve present, decision row present, no supplier or marketplace call. | EVIDENCE.md quotes the row and the cap checks; phase 9 Done | Order goods; write a second parcel; enable email |
| 10 | Indexes + plan close | Not started | 9 | solo | Confirm phases 1-9 are Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. | All four status spots say Done (date); phase 10 Done | Mark Done with phase 9 open; start another plan |

## Suggested three-chat set

After phase 2: chat 1 phase 3 (SQL), chat 2 phase 4 (math). Phase 5 waits until both are Done, then runs alone.

**Solo:** 1, 5, 8, 9, 10
