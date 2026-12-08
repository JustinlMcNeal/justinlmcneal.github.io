# Amazon pod — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/amazon-pod phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/21-amazon-pod-pN-selftest.mjs`.

---

## Phase 1 - Gate check + findings

```text
Do KK brain/amazon-pod phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/brain/20-brain-1-0-close/README.md; docs/plans/brain/01-foundation/PROFIT-SOT.md and FISCAL.md; docs/ops/amazon-sp-api-pause.md; js/admin/lineItemsOrders/api.js (fetchOrderKpis); supabase/functions/sync-amazon-inventory-quantity/index.ts (auth paused and preview); supabase/config.toml function count vs supabase/functions/*/index.ts.

Do: Compute trailing 30-day combined Orders profit with the Orders-page path. If the unfiltered read returns 500 rows, sum eBay, Amazon, and KK slices (10,000-row path) instead. Record the figure, the row count, and plan 20's status in this README. Promote indexes to Active only when plan 20 is Done and profit is at or above $150, or the owner has overridden in writing. Otherwise leave Not started and say the gate failed. Record which Amazon tables and views exist, that preview can still be an SP-API call, and the function-folder count. Read only.

Exit when: findings are in the README; phase 1 is Done only if the gate passed or the owner overrode in writing (indexes Active). If the gate failed, leave phase 1 Not started.
Do not: call SP-API; set secrets; resume crons; edit function code; mark phase 1 Done on a failed gate.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - SP-API decision and function cap

```text
Do KK brain/amazon-pod phase 2.

Read: README findings + PHASES phase 2; docs/ops/amazon-sp-api-pause.md including the helper scripts.

Do: Write docs/plans/brain/21-amazon-pod/DECISION.md. Re-enable steps are only the pause-doc checklist. Use ~$40/mo as the planning figure (owner 2026-12-06, matches the pause doc) and leave the live price confirmation to phase 11. Re-count function folders. Propose retire candidates in a list. State that phases 4-10 add no new function directory.

Exit when: DECISION.md exists with the checklist and the retire list; phase 2 Done.
Do not: spend; set secrets; delete or deploy a function; call Amazon.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Amazon policy pack

```text
Do KK brain/amazon-pod phase 3.

Read: README + PHASES phase 3; docs/plans/brain/01-foundation/DO-NOT-LIST.md and CHANNELS.md; amazon-estimate-listing-fees and amazon-search-product-types headers only.

Do: Write POLICY.md. Fees and category rules are whatever those functions already implement (cite the file). IP and trademark: no list. Backorder and hack-order SKUs: never. ebay_do_not_list true: never, until a written per-SKU allow. End listing: human. Case-by-case means the owner writes the allow; silence is exclude.

Exit when: POLICY.md names KK-0025, KK-0034, KK-0034B, KK-0054, and KK-0033 as excluded; phase 3 Done.
Do not: add a column; call Amazon; change eBay flags.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Amazon Pulse sensors

```text
Do KK brain/amazon-pod phase 4.

Read: README findings (confirmed tables) + PHASES phase 4; supabase/functions/_shared/brainPulseSensors.ts for item shape only.

Do: Add supabase/functions/_shared/brainAmazonSensors.ts with stock, listing health, finances, orders, and sales/traffic readers over the tables phase 1 confirmed. Each reader returns Pulse items or one source-missing item. Drop ebay_do_not_list and site-only backorder SKUs. Fail closed if the flag lookup errors. Comment the usage class as light. No fetch to Amazon.

Exit when: `node scripts/brain/21-amazon-pod-p4-selftest.mjs` exits 0 on the new file; phase 4 Done.
Do not: edit brain-ebay-pulse or brainPulseSensors.ts; deploy; call SP-API.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 5 - Wire sensors into pulse

```text
Do KK brain/amazon-pod phase 5. SOLO.

Read: README + PHASES phase 5; brain-ebay-pulse/index.ts; brainAmazonSensors.ts.

Do: Import the Amazon sensors into the pulse run that already builds eBay items. Keep them on the cached-data path. Do not add a cron and do not add a function directory.

Exit when: the import is in brain-ebay-pulse/index.ts and `node scripts/brain/21-amazon-pod-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: edit brainPulseSensors.ts; deploy; call Amazon. Finish this file before phase 7.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 - Amazon SKU scores

```text
Do KK brain/amazon-pod phase 6.

Read: README + PHASES phase 6; docs/plans/brain/06-sku-score/README.md (function path and platform field); docs/plans/brain/01-foundation/SKU-SCORE.md.

Do: In that score function only, emit an Amazon platform score from the confirmed caches and the locked weight order (profit, velocity, listing health, stock health, cross-channel upside). Exclude do-not-list and backorder SKUs. Why-JSON cites the inputs. If the platform column cannot store the text Amazon, stop and write the blocker in the plan README. Do not guess a new column.

Exit when: the 06 function file contains the Amazon platform path and a type check passes; phase 6 Done. If the platform field cannot store Amazon, leave the phase Not started and write the blocker.
Do not: deploy; new table; call Amazon; mark Done on a blocker.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Cross-learn proposals

```text
Do KK brain/amazon-pod phase 7.

Read: README + PHASES phase 7; SKU-SCORE.md cross-learn paragraph; _shared/brainLog.ts; brain-ebay-pulse/index.ts after phase 5.

Do: Add _shared/brainCrossLearn.ts. When Amazon and eBay scores differ enough that SKU-SCORE would transfer a pattern, write one proposed decision (platform, sku, lever, rationale). Skip do-not-list and policy-blocked SKUs. Call the helper from brain-ebay-pulse once. No listing, price, or qty write.

Exit when: helper and call site exist; `node scripts/brain/21-amazon-pod-p7-selftest.mjs` exits 0; phase 7 Done.
Do not: act on the proposal; deploy; call a marketplace.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Lower-only Amazon qty act

```text
Do KK brain/amazon-pod phase 8.

Read: README + POLICY.md + DECISION.md + PHASES phase 8; brain-safe-act/index.ts; sync-amazon-inventory-quantity/index.ts (call shape only); plan 09 brain_settings; plan 07 experiment rules; _shared/brainLog.ts.

Do: Add preview and confirm for a lower-only Amazon qty act. Recompute sellable qty from the channel view. Refuse when target is not below current Amazon qty, the SKU is do-not-list or backorder, the kill switch is off or unreadable, or the cap is full. Confirm calls sync-amazon-inventory-quantity for one variant and logs a decision row plus brain_act_log. If plan 07 says this SKU already has an active experiment, refuse. Otherwise open one experiment with lever amazon qty. Fail closed on amazon_auth_paused and live_patch_disabled (log failed, do not log applied).

Exit when: `node scripts/brain/21-amazon-pod-p8-selftest.mjs` exits 0; every refusal has a reason; phase 8 Done.
Do not: deploy; run the function; raise qty; call amazon-delete-listing or amazon-patch-listing for price.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 - Amazon qty undo

```text
Do KK brain/amazon-pod phase 9. SOLO.

Read: README + PHASES phase 9; brain-safe-act/index.ts undo path for eBay qty.

Do: Add Amazon undo. Allow it only when the act row is applied, under 7 days, the live qty still equals after_qty, the cap has room, and the SKU is still listable. Restore before_qty through sync-amazon-inventory-quantity. Insert a row with undo_of and mark the original undone. This is the same file as phase 8; run it only after phase 8 is Done.

Exit when: `node scripts/brain/21-amazon-pod-p9-selftest.mjs` exits 0; refusals have reasons; phase 9 Done.
Do not: deploy; call Amazon from this chat.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 10 - Confirm UI

```text
Do KK brain/amazon-pod phase 10.

Read: README + PHASES phase 10; js/shared/adminNav.js wireBell; pages/admin/brain.html; brain-safe-act request shapes.

Do: Amazon stock bell items get preview then confirm, and recent acts get Undo, matching the eBay stock controls. Brain page shows trailing-30d profit against $150 and lists proposed cross-learn rows. Escape text. Browser does not call Amazon.

Exit when: node --check js/shared/adminNav.js passes; phase 10 Done.
Do not: commit; push; edit eBay confirm copy; call Amazon.

Then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Re-enable and deploy

```text
Do KK brain/amazon-pod phase 11. SOLO.

Gated. Auto runs this with the owner's go. Workers do not run this block. Confirm the live Seller Central price, then follow docs/ops/amazon-sp-api-pause.md re-enable steps only: renew Professional, amazon-auth-start until active, set AMAZON_ENABLE_LIVE_PATCH and AMAZON_ENABLE_LIVE_SUBMIT, run scripts/supabase/resume-amazon-crons.mjs. Deploy the changed brain functions. Do not deploy a new function. Do not enable amazon-ai-autofill. Record the price and the deploy result in the README. Do not smoke a listing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Live smoke one listing

```text
Do KK brain/amazon-pod phase 12. SOLO.

Gated. Auto runs this with the owner's go. Workers do not run this block. The owner picks one eligible listing. Preview, confirm a lower qty, verify the live qty, undo, verify the restore. Write EVIDENCE.md with the decision id and act-log ids. No second listing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Runbook

```text
Do KK brain/amazon-pod phase 13.

Read: README + EVIDENCE.md + PHASES phase 13; the pause doc's pause checklist.

Do: Write RUNBOOK.md. Sensors are light cached reads. amazon-ai-autofill stays off. Kill switch and caps live in brain_settings. Re-pause uses the pause scripts and does not delete Amazon history.

Exit when: RUNBOOK.md is linked from the README; phase 13 Done.
Do not: change live secrets or crons.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Indexes + plan close (solo)

```text
Do KK brain/amazon-pod phase 14. SOLO.

Read: README + PHASES + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four say Done (date); phase 14 Done.
Do not: mark Done with phase 12 open; start TikTok work in this chat.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
