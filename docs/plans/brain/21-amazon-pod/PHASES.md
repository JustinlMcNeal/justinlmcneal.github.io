# Amazon pod — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Gated phases 11 and 12 are Auto with owner go. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / research / locks (docs) |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

No database-file phase: this plan adds no table. Sensors read tables phase 1 confirms.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Gate check + findings | Not started | - | solo | Read plan 20 status, Orders profit (PROFIT-SOT path, 500-row rule), pause doc, amazon-* and sync-amazon-inventory-quantity, channel view amazon qty, function folder count, config.toml. Record findings in this README. Promote only if plan 20 is Done and trailing 30d combined profit is at or above $150, or the owner overrode in writing On promote set Auto-chain on and leave Auto-run-gated unchanged. | README names the profit figure, row count, paused-auth behavior, and confirmed tables; phase 1 Done only when that gate passed or the owner overrode in writing, and the indexes are then Active; on a fail leave this row Not started | Call SP-API; deploy; re-enable secrets or crons; edit code |
| 2 | SP-API decision and function cap | Not started | 1 | P | Write DECISION.md: re-enable only via the pause-doc checklist; quote both cost figures; re-count function folders; name retire candidates as proposals; state this plan deploys zero new functions | DECISION.md exists and names the checklist scripts plus a retire-proposal list; phase 2 Done | Spend; set secrets; delete a function; call Amazon |
| 3 | Amazon policy pack | Not started | 1 | P | Write POLICY.md: fees and categories from existing estimate/product-type functions (read code, do not call them), IP caution, case-by-case do-not-list, backorder never, end-listing human | POLICY.md lists the five do-not-list codes as excluded and states the per-SKU allow rule; phase 3 Done | Create a products column; call Amazon |
| 4 | Amazon Pulse sensors | Not started | 1 | F | Pure module or source-scan self-test (no Deno, no node: import). Add _shared/brainAmazonSensors.ts. Read only confirmed caches for stock traps, listing health, finances, orders, and sales/traffic. Missing source becomes an explicit item. Light class. Do-not-list and backorder SKUs dropped, fail closed | File exists; node scripts/brain/21-amazon-pod-p4-selftest.mjs exits 0; each theme returns items or a source-missing item; phase 4 Done | Import into pulse yet; call SP-API; deploy |
| 5 | Wire sensors into pulse | Not started | 4 | solo | Pure module or source-scan self-test (no Deno, no node: import). Call the new sensors from brain-ebay-pulse/index.ts on the cached-data path. Stock and listing themes stay light. No SP-API from pulse | brain-ebay-pulse imports the sensors; node scripts/brain/21-amazon-pod-p5-selftest.mjs exits 0; phase 5 Done | Edit brainPulseSensors.ts; deploy; call Amazon |
| 6 | Amazon SKU scores | Not started | 1 | F | Extend only the nightly score function named in 06-sku-score/README.md so platform Amazon is scored from confirmed caches and SKU-SCORE weights. Exclude do-not-list and backorder SKUs from the Amazon score | Score file names platform Amazon; type check passes; phase 6 Done | New table; deploy; tune coefficients by guessing |
| 7 | Cross-learn proposals | Not started | 5,6 | F | Add _shared/brainCrossLearn.ts and call it from brain-ebay-pulse. When one platform score is far above the other, write a proposed decision via brainLog.ts. Never copy a do-not-list or policy-blocked offer. Propose only | Helper plus one call site exist; a fixture or dry path creates no marketplace write; phase 7 Done | Apply a title, price, or qty; deploy |
| 8 | Lower-only Amazon qty act | Not started | 2,3 | F | Pure module or source-scan self-test (no Deno, no node: import). In brain-safe-act add preview and confirm for amazon_qty_lower: recompute sellable qty, target below current Amazon qty, one variant, do-not-list and backorder refused, kill switch and caps fail closed, decision row and act-log row, then call sync-amazon-inventory-quantity. Open a plan 07 experiment only when that SKU has none active | Code written; node scripts/brain/21-amazon-pod-p8-selftest.mjs exits 0; refusals return reasons; phase 8 Done | Deploy; invoke the sync function; raise qty; delete a listing |
| 9 | Amazon qty undo | Not started | 8 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add undo on brain-safe-act: applied row, inside 7 days, live qty still equals after_qty, cap room, still listable. Restore before_qty through the same sync path. Log undo_of | Undo mode exists; node scripts/brain/21-amazon-pod-p9-selftest.mjs exits 0; phase 9 Done | Deploy; call Amazon |
| 10 | Confirm UI | Not started | 9 | U | In js/shared/adminNav.js, Amazon stock items get Confirm then Confirm change, plus Undo on recent acts. On pages/admin/brain.html show the Amazon gate slice and the pending cross-learn proposals. Escape text | node --check adminNav.js passes; both files exist with the controls; phase 10 Done | Commit; push; call Amazon; edit eBay act copy |
| 11 | Re-enable and deploy | Not started | 5,6,7,9,10 | solo | GATED, Auto, owner go. Confirm Seller Central price, run the pause-doc re-enable checklist, deploy the changed functions, resume Amazon crons with the existing script. No new function | Seller connection active or the owner stopped; changed functions deployed; crons restored; README notes the price paid; phase 11 Done | Smoke a listing; end a listing; turn on amazon-ai-autofill |
| 12 | Live smoke one listing | Not started | 11 | solo | GATED, Auto, owner picks one listing. Preview, confirm a lower qty, verify, undo, verify. Record EVIDENCE.md with decision id and act-log ids | Both directions verified on that one listing; phase 12 Done | Touch a second listing; raise above the logged before_qty except via undo |
| 13 | Runbook | Not started | 12 | X | Write RUNBOOK.md: light sensors, paused autofill, kill switch, cap, who may re-pause with the pause scripts | RUNBOOK.md linked from this README; phase 13 Done | Change live settings |
| 14 | Indexes + plan close (solo) | Not started | 13 | solo | Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Require every earlier row Done. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses Done (date); phase 14 Done | Start plan 23; mark Done with phase 12 open |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 decision doc | Phase 3 policy pack | Phase 4 sensors |
| Phase 6 scores | Phase 8 act (after 2 and 3) | — |

**Solo:** 1, 5, 9, 11, 12, 14. Phase 10 is U and waits on 9. Phase 7 waits until phase 5 has finished with brain-ebay-pulse.
