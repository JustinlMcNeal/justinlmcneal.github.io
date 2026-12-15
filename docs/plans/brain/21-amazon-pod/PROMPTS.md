# Amazon pod — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/amazon-pod phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/21-amazon-pod-pN-selftest.mjs`. This plan writes no migration.

---

## Phase 1 - Gate check + findings

```text
Do KK brain/amazon-pod phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/brain/20-brain-1-0-close/README.md; docs/plans/brain/01-foundation/PROFIT-SOT.md and FISCAL.md; docs/ops/amazon-sp-api-pause.md; js/admin/lineItemsOrders/api.js (fetchOrderKpis); supabase/functions/sync-amazon-inventory-quantity/index.ts (auth paused and preview); supabase/functions/_shared/brainExperimentCore.ts (canonicalLever, windowFor); supabase/functions/_shared/ebayDoNotList.ts; supabase/config.toml function count vs supabase/functions/*/index.ts. Require _shared/brainLog.ts, brain_experiments, brain_settings, and _shared/brainScore.ts on disk.

Do: If plan 20 does not start with Done, or any of those four artifacts is missing, stop and leave Not started. Do not recreate them. Compute trailing 30-day combined Orders profit with the Orders-page path, finance_status complete and estimated_no_ad_fee only. If the unfiltered read returns 500 rows, sum eBay, Amazon, and KK slices (10,000-row path) instead. A query error is not $0 and is not a pass. Record the figure, the row count, and plan 20's status in this README. Promote indexes to Active only when profit is at or above $150, or the owner has already overridden in writing in this README. Otherwise leave Not started and say the gate failed. Record which Amazon tables and views exist, that preview can still be an SP-API call, that loadEbayDoNotListProductIds returns an empty set on lookup error, that canonicalLever has no qty token, and the function-folder count. Record that this plan writes no migration and does not claim 20270207 or 20270208. Set Auto-chain on and leave Auto-run-gated off.

Exit when: findings are in the README; phase 1 is Done only if the gate passed or the owner overrode in writing (indexes Active). If the gate failed, leave phase 1 Not started.
Do not: call SP-API; set secrets; resume crons; edit function code; mark phase 1 Done on a failed or errored gate; write SQL.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - SP-API decision and function cap

```text
Do KK brain/amazon-pod phase 2.

Read: README findings + PHASES phase 2; docs/ops/amazon-sp-api-pause.md including the helper scripts; scripts/supabase/resume-amazon-crons.mjs.

Do: Write docs/plans/brain/21-amazon-pod/DECISION.md. Re-enable steps are only the pause-doc checklist. Use ~$40/mo as the planning figure (owner 2026-12-06, matches the pause doc) and leave the live price confirmation to phase 11. Mention the older ~$25 figure as retired. Re-count function folders. Propose retire candidates in a list. State that phases 4-10 add no new function directory. State that each resumed net.http_post must include timeout_milliseconds := 60000.

Exit when: DECISION.md exists with the checklist and the retire list; phase 2 Done.
Do not: spend; set secrets; delete or deploy a function; call Amazon.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Amazon policy pack

```text
Do KK brain/amazon-pod phase 3.

Read: README + PHASES phase 3; docs/plans/brain/01-foundation/DO-NOT-LIST.md and CHANNELS.md; amazon-estimate-listing-fees and amazon-search-product-types headers only; ebayDoNotList.ts.

Do: Write POLICY.md. Fees and category rules are whatever those functions already implement (cite the file). IP and trademark: no list. Backorder and hack-order SKUs: never. ebay_do_not_list must be exactly false to allow; a lookup error refuses. End listing: human. Case-by-case means the owner writes the allow; silence is exclude. Empty-on-error is not clearance.

Exit when: POLICY.md names KK-0025, KK-0034, KK-0034B, KK-0054, and KK-0033 as excluded; phase 3 Done.
Do not: add a column; call Amazon; change eBay flags.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Amazon Pulse sensors

```text
Do KK brain/amazon-pod phase 4.

Read: README findings (confirmed tables) + PHASES phase 4; supabase/functions/_shared/brainPulseSensors.ts for item shape only.

Do: Add supabase/functions/_shared/brainAmazonSensors.ts with stock, listing health, finances, orders, and sales/traffic readers over the tables phase 1 confirmed. Theme strings: amazon_stock, amazon_listing, amazon_finance, amazon_orders, amazon_traffic. Each reader returns items or one source-missing item. Drop SKUs unless ebay_do_not_list === false, and drop site_only_backorder. On lookup error, refuse that SKU. Do not treat an empty helper set as clear. Comment the usage class as light. No fetch to Amazon. Do not edit PulseItem or THEME_LEVERS (phase 5 owns those files).

Exit when: `node scripts/brain/21-amazon-pod-p4-selftest.mjs` exits 0; phase 4 Done.
Do not: edit brain-ebay-pulse, brainPulseSensors.ts, brainPulseUtils.ts, or brainLogCore.ts; deploy; call SP-API.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 5 - Wire sensors into pulse

```text
Do KK brain/amazon-pod phase 5. SOLO.

Read: README + PHASES phase 5; brain-ebay-pulse/index.ts; brainAmazonSensors.ts; brainPulseUtils.ts PulseItem theme union; brainLogCore.ts THEME_LEVERS.

Do: Add amazon_stock, amazon_listing, amazon_finance, amazon_orders, and amazon_traffic to PulseItem["theme"]. Add the same keys to THEME_LEVERS in brainLogCore.ts: amazon_stock → qty, amazon_listing → listing, amazon_finance → price, amazon_orders → orders, amazon_traffic → traffic. Import the Amazon sensors into the existing cached scan that already builds eBay items. Do not add a pulse mode. Keep preview, send, and store. Do not add a cron and do not add a function directory.

Exit when: the import is in brain-ebay-pulse/index.ts, both maps contain the five keys, and `node scripts/brain/21-amazon-pod-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: edit brainPulseSensors.ts; deploy; call Amazon. Finish this file before phase 7.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Prove the edge file by reading source. Do not import an edge file that uses Deno into the self-test.
```

## Phase 6 - Amazon SKU scores

```text
Do KK brain/amazon-pod phase 6.

Read: README + PHASES phase 6; docs/plans/brain/06-sku-score/README.md (brainScore.ts and platform amazon); docs/plans/brain/01-foundation/SKU-SCORE.md.

Do: In _shared/brainScore.ts only, emit an Amazon platform score from the confirmed caches and the locked weight order (profit, velocity, listing health, stock health, cross-channel upside). Include a SKU only when ebay_do_not_list === false and it is not site-only backorder. On lookup error, leave that SKU unscored. Why-JSON cites the inputs. If the platform check cannot store amazon, stop, leave this phase Not started, and write the blocker in the plan README. Do not guess a new column. Do not edit brainPulseUtils.ts or brainLogCore.ts.

Exit when: `node scripts/brain/21-amazon-pod-p6-selftest.mjs` exits 0; phase 6 Done.
Do not: deploy; new table; call Amazon; mark Done on a blocker; hardcode a window.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Prove the edge file by reading source. Do not import an edge file that uses Deno into the self-test.
```

## Phase 7 - Cross-learn proposals

```text
Do KK brain/amazon-pod phase 7.

Read: README + PHASES phase 7; plan 06 cross_learn_candidate rule (max - min >= 20); _shared/brainLog.ts; _shared/brainExperimentCore.ts canonicalLever and windowFor; brain-ebay-pulse/index.ts after phase 5.

Do: Add _shared/brainCrossLearn.ts. When Amazon and eBay scores differ by at least 20 points on scored platforms, write one proposed decision (platform, sku, lever, rationale). The lever token must be one canonicalLever already maps. If the proposal names a window, use windowFor of that token only. Skip do-not-list and policy-blocked SKUs. Lookup error skips the SKU. Call the helper from brain-ebay-pulse once. No listing, price, or qty write. Do not open an experiment.

Exit when: helper and call site exist; `node scripts/brain/21-amazon-pod-p7-selftest.mjs` exits 0; phase 7 Done.
Do not: act on the proposal; deploy; call a marketplace; hardcode 14 or 21; use the token amazon qty.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Lower-only Amazon qty act

```text
Do KK brain/amazon-pod phase 8.

Read: README + POLICY.md + DECISION.md + PHASES phase 8; brain-safe-act/index.ts; sync-amazon-inventory-quantity/index.ts (call shape only); plan 09 brain_settings; plan 07 one-open-experiment rule; _shared/brainLog.ts.

Do: Add amazon_qty_preview and amazon_qty_confirm. Recompute sellable qty from v_inventory_channel_sync_candidates by product_id (no code column) and get_channel_sync_available_qty. Virtual parents use inventory_bundle_rules.rule_type = virtual_bundle. Refuse when target is not below current Amazon qty, the SKU is do-not-list or backorder, the flag lookup errors, the kill switch is off or unreadable, the amazon_qty_lower flag or cap is missing, or an experiment is already open on that SKU. Do not open an experiment. Do not call canonicalLever or windowFor with amazon qty. Preview writes zero marketplace calls. Confirm calls sync-amazon-inventory-quantity for one variant and logs a decision row plus brain_act_log. Fail closed on amazon_auth_paused and live_patch_disabled (log failed, do not log applied).

Exit when: `node scripts/brain/21-amazon-pod-p8-selftest.mjs` exits 0; every refusal has a reason; phase 8 Done.
Do not: deploy; run the function; raise qty; call amazon-delete-listing or amazon-patch-listing for price.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Prove the edge file by reading source. Do not import an edge file that uses Deno into the self-test.
```

## Phase 9 - Amazon qty undo

```text
Do KK brain/amazon-pod phase 9. SOLO.

Read: README + PHASES phase 9; brain-safe-act/index.ts undo path for eBay qty.

Do: Add amazon_qty_undo. Allow it only when the act row is applied, under 7 days, the live qty still equals after_qty, the cap has room, and the SKU is still listable (ebay_do_not_list === false, lookup error refuses). Restore before_qty through sync-amazon-inventory-quantity. Insert a row with undo_of and mark the original undone. This is the same file as phase 8; run it only after phase 8 is Done.

Exit when: `node scripts/brain/21-amazon-pod-p9-selftest.mjs` exits 0; refusals have reasons; phase 9 Done.
Do not: deploy; call Amazon from this chat.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Prove the edge file by reading source. Do not import an edge file that uses Deno into the self-test.
```

## Phase 10 - Confirm UI

```text
Do KK brain/amazon-pod phase 10.

Read: README + PHASES phase 10; js/shared/adminNav.js BELL_THEME_PAGES; pages/admin/brain.html; brain-safe-act request shapes. Phase 5 must already have added the five themes.

Do: Add BELL_THEME_PAGES.amazon_stock, amazon_listing, amazon_finance, amazon_orders, and amazon_traffic. amazon_stock gets preview then confirm, and recent acts get Undo, matching the eBay stock control shape. Do not change stock_sync copy. The other four Amazon themes deep-link only, with no qty Confirm. Brain page shows trailing-30d profit against $150 and lists proposed cross-learn rows. Escape text. Browser does not call Amazon.

Exit when: node --check js/shared/adminNav.js passes; phase 10 Done.
Do not: commit; push; edit eBay confirm copy; call Amazon.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Re-enable and deploy (GATED)

```text
Do KK brain/amazon-pod phase 11. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover Professional spend or a live secret change.

Read: README + PHASES phase 11; docs/ops/amazon-sp-api-pause.md re-enable checklist; scripts/supabase/resume-amazon-crons.mjs; DECISION.md.

Do:
1. Justin confirms the live Seller Central Professional price. Write that price in this README before any spend. Planning figure stays ~$40/mo until that number is written. Do not enter a card yourself.
2. Justin renews Professional in Seller Central, then re-auths from Amazon admin (amazon-auth-start) until status is connected/active.
3. `npx supabase secrets set AMAZON_ENABLE_LIVE_PATCH=true AMAZON_ENABLE_LIVE_SUBMIT=true --project-ref yxdzvzscufkvewecvagq`. Do not print other secret values. Leave amazon-ai-autofill off. Leave AMAZON_ENABLE_LIVE_DELETE false.
4. Edit scripts/supabase/resume-amazon-crons.mjs so each net.http_post includes timeout_milliseconds := 60000, and add --print that prints the SQL with the Authorization bearer redacted. Run `node scripts/supabase/resume-amazon-crons.mjs --print` and read it. Then run `node scripts/supabase/resume-amazon-crons.mjs`. Do not reschedule eBay or analytics jobs.
5. `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
6. `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
   Never `supabase functions download` in the repo root. Do not deploy a new function.
7. Unauthenticated POST to both functions returns 401. Record the price and the deploy result in the README.
Do not: smoke a listing; end a listing; invoke sync-amazon-inventory-quantity; call pulse for a scan that writes.

Exit when: connection active or the owner stopped; both functions deployed; Amazon crons restored with the timeout; 401s recorded; phase 11 Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 - Live smoke one listing (GATED)

```text
Do KK brain/amazon-pod phase 12. SOLO.
**Auto-run-gated:** off — wait for Justin's explicit go in this chat. Standing go does not cover a live Amazon qty write.

Read: README + PHASES phase 12; amazon_qty_preview / amazon_qty_confirm / amazon_qty_undo shapes.

Do: Justin picks one eligible listing (ebay_do_not_list === false, not site-only backorder, no open experiment). Run amazon_qty_preview, then amazon_qty_confirm for a qty below current Amazon qty, verify the live qty, amazon_qty_undo, verify the restore. If amazon_qty_lower is absent from act_type_enabled or daily_caps, turn that one key on with settings_update (shallow-merge, is_test true on the settings decision). Do not clear ebay_qty_lower. Prefer is_test true on the smoke decision. Do not DELETE brain_decisions. Write EVIDENCE.md with the decision id and act-log ids.

Exit when: both directions verified on that one listing; phase 12 Done.
Do not: touch a second listing; raise qty except via undo; call amazon-delete-listing; open an experiment.
On hard failure: Blocked without -Chain: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Runbook

```text
Do KK brain/amazon-pod phase 13.

Read: README + EVIDENCE.md + PHASES phase 13; the pause doc's pause checklist.

Do: Write RUNBOOK.md. Sensors are light cached reads. amazon-ai-autofill stays off. Kill switch and caps live in brain_settings. Re-pause uses the pause scripts and does not delete Amazon history. Name the five themes and the THEME_LEVERS map. State that amazon qty does not open an experiment and that window days come only from windowFor. Link the file from this README.

Exit when: RUNBOOK.md is linked from the README; phase 13 Done.
Do not: change live secrets or crons.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Indexes + plan close (solo)

```text
Do KK brain/amazon-pod phase 14. SOLO.

Read: README + PHASES + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done. Set Status Done (YYYY-MM-DD) and Auto-chain off on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Leave Auto-run-gated off.

Exit when: those four say Done (date); phase 14 Done.
Do not: mark Done with phase 12 open; start TikTok work in this chat.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/21-amazon-pod -Phase 14 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
