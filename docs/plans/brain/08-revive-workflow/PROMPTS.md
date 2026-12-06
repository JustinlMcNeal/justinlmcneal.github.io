# KK Brain revive workflow — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/revive-workflow phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs; never apply migrations or deploy; never spend money; never commit or push to main; never print secrets. There is no gated phase. Workers do not deploy `brain-ebay-pulse` and do not end listings. The machine is light.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/revive-workflow phase 1. SOLO.

Read: docs/plans/brain/08-revive-workflow/README.md and PHASES phase 1; docs/plans/brain/07-learning-loop/README.md Status and its experiments migration; docs/plans/brain/01-foundation/REVIVE-CHECKLIST.md; supabase/functions/_shared/brainPulseSensors.ts sensorRevive (do not edit it).

Do: Append Phase 1 findings. Confirm revive_step, skips, next_action, relaunch_week, and package exist on the experiments migration. Grep supabase/migrations for a backorder column and record that none exists. Mark indexes Active only if plan 07 is Done and those columns exist. Leave Auto-chain off. If columns are missing, leave phase 1 Not started and do not write SQL.

Exit when: findings are in the README; phase 1 is Done only if 07 is Done, columns exist, and indexes are Active.
Do not: write a migration; deploy; edit sensorRevive.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Lever order module

```text
Do KK brain/revive-workflow phase 2.

Read: REVIVE-CHECKLIST.md ordered table; plan README; brainExperiment.ts windowFor; PHASES phase 2.

Do: Add supabase/functions/_shared/brainRevive.ts. Export the lever order: price, bundle, images, title, ads, ship_offer, season, supplier. Import windowFor. Do not copy day counts into a second constant.

Exit when: deno check passes and the order matches the checklist; phase 2 Done.
Do not: call eBay; add a migration.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Start triggers

```text
Do KK brain/revive-workflow phase 3. SOLO.

Read: plan README start rules; PHASES phase 3; brainRevive.ts.

Do: Add a pure start decision. Eligible only when ebay_status is active, ebay_do_not_list is exactly false, and the sales list has no sold_at inside 30 days and none inside 90 days. Result status is proposed, not active. Cap argument defaults to 5. Do not use CTR or order-level soft profit as a trigger. Do not edit the pulse sensor.

Exit when: the function is in the module and a 90-day sale returns not eligible; phase 3 Done.
Do not: flip a row to active; deploy.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Propose-end package

```text
Do KK brain/revive-workflow phase 4.

Read: REVIVE-CHECKLIST.md propose-end section; PHASES phase 4; brainRevive.ts.

Do: Add a package builder. Fields: sku, platform, log summary, stock left, restock note (stop restocking unless the caller says otherwise), site-only fire-sale note, and an explicit human-end line. Allow propose_end only when every applicable lever is finished or skipped and none is proposed or active, and at least one lever was tried or skipped with a reason. The draft decision uses lever propose_end and status proposed. No function name that ends a listing.

Exit when: the builder returns that draft and a grep of brainRevive.ts shows no ebay-manage-listing and no end-listing call; phase 4 Done.
Do not: call a marketplace; auto-end.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Exclusion guards

```text
Do KK brain/revive-workflow phase 5.

Read: plan README exclusion locks; DO-NOT-LIST.md; PHASES phase 5.

Do: If ebay_do_not_list is not exactly false, skip the checklist and append skips reason ebay_do_not_list. If policy_flags.site_only_backorder is true, skip with reason site_only_backorder. A missing flag is not backorder. Do not skip unrelated SKUs.

Exit when: both skip reasons are implemented; phase 5 Done.
Do not: add a products column; mark every SKU skipped.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Wire evaluate source

```text
Do KK brain/revive-workflow phase 6. SOLO.

Read: plan README; PHASES phase 6; brain-ebay-pulse/index.ts mode evaluate; brainRevive.ts; brainLog.ts.

Do: From mode evaluate, ask the revive helpers who may start and who has earned propose-end. Write light decisions through brainLog.ts. Keep the cap at 5 new proposals per pass. Do not insert a second open experiment for a SKU. Do not deploy. Do not add a config.toml entry. Do not edit sensorRevive.

Exit when: deno check passes on brain-ebay-pulse and brainRevive.ts; phase 6 Done.
Do not: deploy; schedule a cron; call eBay or ebay-manage-listing.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Fixture tests

```text
Do KK brain/revive-workflow phase 7.

Read: brainRevive.ts; PHASES phase 7.

Do: Add supabase/functions/_shared/brainRevive.test.ts and run it with deno test. Cases: do-not-list is skipped; a sale inside 90 days blocks start; a second lever is refused while one row is open; relaunch is one package; propose-end text does not end a listing; a missing backorder flag does not skip the SKU.

Exit when: deno test for that file passes; phase 7 Done.
Do not: hit the network; write to the database.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Candidate query

```text
Do KK brain/revive-workflow phase 8.

Read: PHASES phase 8; v_ebay_product_recent_sales columns (product_code, sold_at); products.ebay_status and ebay_do_not_list.

Do: Write scripts/supabase/brain-revive-candidates.sql as a single SELECT: ebay_status active, ebay_do_not_list false, no sale in 30 days, and no sale in 90 days. Run it read-only. Record the count in the plan README. If the DB cannot be read, leave the phase Not started.

Exit when: the README has the count and the SQL file has no INSERT, UPDATE, or DELETE; phase 8 Done.
Do not: insert experiments; call eBay.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Runbook

```text
Do KK brain/revive-workflow phase 9.

Read: plan README; REVIVE-CHECKLIST.md; PHASES phase 9.

Do: Write docs/ops/brain-revive-workflow.md. Include the lever order, the 30-day plus 90-day start rule, skip reasons, the propose-end package, and the sentence that a human ends the listing. State plainly that this plan does not deploy, so live behavior starts on a later deploy of brain-ebay-pulse. Link the runbook from the plan README.

Exit when: the runbook exists, is linked, and says never auto-end; phase 9 Done.
Do not: claim the workflow is already live.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Indexes + plan close (solo)

```text
Do KK brain/revive-workflow phase 10. SOLO.

Read: this plan README and PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-9 are Done and deno test for brainRevive.test.ts still passes. Set Status Done (date) on this README, both plan indexes, and the roadmap row.

Exit when: all four say Done (date); phase 10 Done.
Do not: deploy brain-ebay-pulse; add a migration; start another plan's code.
Stop.
```
