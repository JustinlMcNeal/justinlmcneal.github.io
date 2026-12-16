# KK Brain true $2 profit floor — phases

**One-and-done.** Auto-chain off until promote. Gated phases **9, 10, 11**. No new Edge function. Marketplace writes only through existing plan 16 / 54 confirm, auto, restore, and undo paths. Never auto-end. Never spend. Never touch do-not-list, frozen coins KK-0067 / KK-0069 / Lucky Set, or backorder. SQL through `brain-exec-sql` only if phase 1 proves a view change. No `supabase db push`. No `node:*` under `supabase/functions`.

| Parallel | Meaning |
|---|---|
| `A` | Pure floor helper and selftest, disjoint from later shared-file wiring |
| `B` | Label-known scoring files, disjoint from the floor helper |
| `solo` | Shared `brain-safe-act` / `brain-ebay-pulse` / live gates / indexes / close |

## Waves

| Wave | Phases | Why |
|---|---|---|
| Wave 1 | 1 | Promote gate and read-only findings |
| Wave 2 | 2, 4 | Floor helper beside label-known scoring |
| Wave 3 | 3 | Price and ads rules on the new floor |
| Wave 4 | 5, 6 | Shared-file callers, then nightly picker |
| Wave 5 | 7, 8 | Dry audit artifact and runbook |
| Wave 6 | 9, 10, 11 | Deploy, restored smoke, scoped push and close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Done (2026-12-16 — 47 SKUs: 20 clear / 26 under / 1 refuse; no view change) | - | solo | Hard-stop unless Depends are Done. If plan 63 is still editing `brain-ebay-pulse` or `brain-safe-act`, record Blocked and stop. Confirm README locks and indexes. Read-only: count active eBay products; for each, current price, ad rate, product CPI, max variant CPI, weight, estimated label, paid-label average from `v_brain_label_cost`, and whether current price clears a $2 floor on that stack; list open price experiments including KK-0059; list recent plan 54 price lowers; name every caller of `hardFloorCents`, `landedFromProduct`, `evaluatePriceFloor`, and `priceTarget`; confirm whether eBay window scoring treats label $0 as settled; confirm prefix `20270251` free; name whether a view change is required. Record `Phase 1 findings` in README. | Findings in README; indexes stay Not started unless the owner already promoted; phase 1 Done | Apply SQL; deploy; change a price; implement helpers |
| 2 | Conservative floor helper | Done (2026-12-16 — conservative floor helper; 65 selftest 22/22, Yellow fixture fails floor) | 1 | A | Add or extend pure helpers so landed CPI is the max of product default and active variant override CPI, label is the max of `estimateLabelCost(weight)` and paid-label average/last paid when present, and `minMarginUsd` / `hardFloorCents` use `max($2.00, 10% of that landed)`. Missing cost or label returns null. Selftest `scripts/brain/65-true-profit-floor-selftest.mjs` covers: KK-0059 Yellow $12.35 / 10% ads / $3.29 / $5.97 fails; same SKU on product CPI $1.91 and $4.85 label is not allowed to pass by using the cheaper stack; missing label refuses; site floor still uses site fees and the $2 bar. No Deno or `node:` imports in function files. | Selftest exits 0 and names the Yellow fixture fail; phase 2 Done | Wire live writers; deploy; change a listing |
| 3 | Price and ads rules | Done (2026-12-16 — price/ads/BO floor rules; 65 selftest 38/38, plan 54 selftests green) | 2 | solo | In `priceOfferOptimizeCore.ts`: `priceTarget` raises when live price is under the new floor; holds when price clears the floor and profit per unit is under $2; never lowers because units are 0 or profit is thin; raise above the floor only with the existing sold-price evidence rule; clamp raises to 10%. `adDecision` still lowers when profit per unit is under $2. Best Offer auto-accept and auto-decline stay at or above the new floor. Selftest covers under-floor raise, thin-profit hold, no thin-profit lower, and Best Offer refuse below floor. | Selftest exits 0; phase 3 Done | Call eBay; change a live listing |
| 4 | Label-known eBay scoring | Done (2026-12-16 - label_pending loader + keepBlockedByLabel; selftest 28/0; no SQL) | 1 | B | Make eBay experiment window orders and `ebayProfitWindow` count a sale only after label cost is known, matching `siteProfitWindow`. `complete` with label $0 stays pending. Keep cannot fire on negative labeled profit per unit. Selftest covers unlabeled complete order ignored, labeled loss not kept, and one unlabeled sale not treated as a win. Prefer loader/filter changes over rewriting `v_order_summary_plus`. If phase 1 proved a view change, write `NOT APPLIED` SQL under `20270251*` and a SELECT-only check. | Selftest exits 0; any SQL remains unapplied; phase 4 Done | Apply SQL; change Orders KPI math unless findings required it |
| 5 | Wire floor callers | Done (2026-12-16 - callers on conservative floor: listing-create landed+label, pack label/bar, site fire-sale landed CPI; 65 selftest 50/0, plans 16/42/53/54/58 green) | 2, 3 | solo | Point every automatic and confirm floor caller at the new helper: `priceOfferOptimize.ts` channel brief (stop using product-only `landedFromProduct` and weight-only label), `brainPriceAct.ts` preview/confirm, `brainSellerOffer.ts` / `brainSellerOfferPolicy.ts`, `brainQtyMultiBuyCore.ts`, `bundleListingCreateCore.ts`, listing-create cores that reuse the floor, and site fire-sale math if it currently uses a softer bar than $2 after label. Keep channel separation. Keep protected-coin and DNL refusals. Run existing plan 16 / 42 / 53 / 54 / 58 selftests that cover shared floors. | Named callers use the helper; related selftests exit 0; phase 5 Done | Deploy; write a live marketplace |
| 6 | Nightly under-floor repair | Done (2026-12-16 — nightly ranks under-floor first; missing floor skips floor_unreachable; local dry picker writes nothing) | 5 | solo | In `price_offer_optimize` / `price_auto_apply`, prefer listings whose live price is under the new floor. Raise inside existing caps, one lever, experiment, undo. Skip open experiments, 14-day churn, DNL, backorder, frozen coins. If one 10% step cannot reach the floor, take the capped step and leave the SKU eligible on a later night after churn. If the floor cannot be cleared on the raise path, write one Activity/decision note that the floor is unreachable; do not hunt a supplier. Dry-run writes nothing. | Dry-run lists under-floor raises and unreachable skips; written 0 on dry-run; phase 6 Done | Live raise; new cron unless phase 1 required one |
| 7 | Dry floor audit | Done (2026-12-16 — FLOOR-AUDIT.md lists 47 active eBay SKUs; 20 clear / 26 under / 1 refuse) | 6 | solo | Read-only audit of every active eBay product: current price vs new $2 floor, under-floor list, paid label vs estimate, variant CPI vs product CPI. Write `FLOOR-AUDIT.md` and start `EVIDENCE.md`. KK-0059 is one row, not a special write. | Audit file lists every active eBay SKU; phase 7 Done | Marketplace writes; invent missing labels |
| 8 | Runbook | Done (2026-12-16 — ops runbook and plan RUNBOOK name flags-off and restore-trial rollback; $2 bar) | 6 | solo | Write `docs/ops/true-profit-floor.md` and this plan’s `RUNBOOK.md`: floor inputs, $2 bar, raise/hold rules, label-known scoring, caps, rollback (flags off, restore trial), and the plan 63 conflict note. | Both files exist and name the rollback; phase 8 Done | Push; deploy |
| 9 | Apply + deploy (GATED) | Done (2026-12-16 - safe-act v54 and pulse v61 deployed; 401 holds; dry-run writes 0) | 7, 8 | solo | Owner go. Backup. Apply `20270251*` only if phase 4 wrote it. Deploy touched functions (`brain-safe-act`, `brain-ebay-pulse`, and any other function that imported a changed shared file), keep each JWT setting, `--use-api` on 502. Unauthenticated `price_auto_apply` returns 401. Function count unchanged. Dry-run nightly mode writes nothing. Record versions in `EVIDENCE.md`. | Deploy live; 401 holds; dry-run writes 0; phase 9 Done | `supabase db push`; live unrestored raise; print secrets |
| 10 | Live smoke (GATED) | Done (2026-12-16 - KK-0045 is_test raise restored; KK-0059 and coins unchanged) | 9 | solo | Owner go. Dry-run first. If an eligible under-floor SKU exists that is not DNL, backorder, frozen coin, or in an open experiment, raise it with `is_test` true only when the result stays inside the 10% cap, read back, restore, read back. If none is eligible, record the skip. Confirm KK-0059 live price is unchanged by this smoke. Confirm frozen coins unchanged. | Smoke restored or skip recorded; KK-0059 and coins unchanged; phase 10 Done | Leave a smoke value live; touch coins/DNL; print secrets |
| 11 | Scoped push + close (GATED) | Not started | 10 | solo | Owner go. Temp worktree off `origin/main`, no force. Push only files this plan changed, plan 65 docs, runbook, three indexes, roadmap. Set Status `Done (YYYY-MM-DD)` and Auto-chain off on README and the three indexes. | Only named files pushed; four Status values Done; phase 11 Done | Force push; unrelated files; start plan 64 or 63 work |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 floor helper | Phase 4 label-known scoring | — |
| Phase 7 dry audit | Phase 8 runbook | — |

**Solo:** 1, 3, 5, 6, 9, 10, 11. Never run this plan beside plan 63 on `brain-ebay-pulse` or `brain-safe-act`.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
