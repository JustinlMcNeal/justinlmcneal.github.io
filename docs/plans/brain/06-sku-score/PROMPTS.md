# KK Brain SKU score — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/sku-score phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs; never apply migrations or deploy; never spend money; never commit or push to main; never print secrets. Phases 8, 9, 10, and 11 are gated. Workers do not run them. The nightly job is light.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/sku-score phase 1. SOLO.

Read: docs/plans/brain/06-sku-score/README.md and PHASES phase 1; docs/plans/brain/05-decision-log/README.md Status; docs/plans/brain/01-foundation/SKU-SCORE.md; supabase/migrations/20260512_ebay_product_recent_sales_view.sql; supabase/functions/_shared/brainPulseSensors.ts (sensorListingHealth ctr-gap-note); supabase/config.toml.

Do: Append Phase 1 findings. Name real columns only. State that order profit is not per SKU and that CTR is unwired. Mark indexes Active only if plan 05 Status starts with Done. Leave Auto-chain off. If 05 is not Done, leave phase 1 Not started.

Exit when: findings are in the README; phase 1 is Done only if 05 is Done and indexes are Active.
Do not: add a function; call eBay Analytics; invent a CTR table.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Score tables migration file

```text
Do KK brain/sku-score phase 2.

Read: plan README locked decisions; PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql.

Do: Write one migration, prefix confirmed free. brain_sku_scores: sku, platform, score nullable, why jsonb not null, computed_at, coefficients_version. Unique (sku, platform). brain_sku_score_history: append-only copy of those fields plus id. RLS as in the act-log migration: admin select via COALESCE(public.is_admin(), false), service role all, revoke anon and public, authenticated SELECT only.

Exit when: the file exists and is not applied; phase 2 Done.
Do not: apply it; edit brain-ebay-pulse.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Score module

```text
Do KK brain/sku-score phase 3.

Read: plan README starting weights; PHASES phase 3; SKU-SCORE.md.

Do: Add supabase/functions/_shared/brainScore.ts. Pure function. Weights profit 40, velocity 25, listing 15, stock 15, cross 5, with COEFFICIENTS_VERSION. Renormalize over subscores that exist. Never store a missing subscore as zero. Profit only from single-line finance-complete orders. Velocity blend max(units_30d, units_90d/3). Listing health uses image and name only; ctr stays null. Do-not-list yields null eBay and overall scores and why.excluded. Site and Amazon scores stay null with why.not_scored_this_plan. Overall equals eBay this plan. No HTTP and no eBay client.

Exit when: deno check passes; phase 3 Done.
Do not: deploy; hard-code a score from memory.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Coefficient tuning (read-only)

```text
Do KK brain/sku-score phase 4. SOLO.

Read: plan README; brainScore.ts; PHASES phase 4.

Do: SELECT-only against live data for units_30d, units_90d, single-line complete profit, sellable qty, and ebay_do_not_list. Record a small before/after table in the plan README (code, units, profit note, score, why). Bump COEFFICIENTS_VERSION only if you change a number, and record the old and new weights. If the database cannot be read, leave the phase Not started. Do not invent figures.

Exit when: the README table is from query output and includes a null eBay score for a do-not-list code; phase 4 Done.
Do not: INSERT or UPDATE; call eBay; deploy.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Wire mode score

```text
Do KK brain/sku-score phase 5. SOLO.

Read: plan README; PHASES phase 5; supabase/functions/brain-ebay-pulse/index.ts auth and mode store; _shared/brainScore.ts; _shared/brainLog.ts.

Do: Add mode score. Same auth as store (cron secret or admin JWT). Load first-party rows only. dry_run returns scores and writes nothing. A real run upserts brain_sku_scores, appends history, and writes one light decision for the run (actor sku-score, lever score), not one per SKU. Classify the path light in a comment. Do not change store, preview, or send.

Exit when: deno check passes; phase 5 Done.
Do not: deploy; send email; call a marketplace.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Rank pulse items

```text
Do KK brain/sku-score phase 6.

Read: PHASES phase 6; brain-ebay-pulse/index.ts; buildNotificationRows in _shared/brainPulseUtils.ts.

Do: Before bell rows are built, sort actionable items that have an overall score ascending (lowest score first). Items with a null or missing score keep their current order after the scored items. Do not drop unscored items. Do not edit brainPulseSensors.ts.

Exit when: deno check passes; phase 6 Done.
Do not: deploy; change sensor SQL.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Cron SQL file

```text
Do KK brain/sku-score phase 7.

Read: scripts/supabase/brain-notifications-cron.sql; PHASES phase 7; plan README cron lock.

Do: Write scripts/supabase/brain-sku-score-cron.sql. Job name brain-sku-score-nightly. Schedule UTC hours 6 and 7 with a guard that America/New_York hour is 2. Body {"mode":"score"}. Secret placeholder __CRON_SECRET__ only. Comment: light job. Unschedule-and-recreate the same job name, matching the notifications file. Do not copy a real secret into the file.

Exit when: the file exists and contains the placeholder, not a live secret; phase 7 Done.
Do not: apply the cron; deploy.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Apply migration (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/sku-score phase 8. SOLO.

Do: Apply the score migration. Confirm RLS is on and a non-admin authenticated select sees no rows.

Exit when: both tables exist and anon is revoked.
Do not: deploy; run mode score; print secrets.
```

## Phase 9 - Deploy pulse (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/sku-score phase 9. SOLO.

Do: Deploy brain-ebay-pulse only. verify_jwt stays false. Confirm unauthenticated POST returns 401. Do not add a config.toml function.

Exit when: 401 holds and the function count is unchanged.
Do not: schedule the cron yet; call eBay.
```

## Phase 10 - Schedule cron (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/sku-score phase 10. SOLO.

Do: Apply scripts/supabase/brain-sku-score-cron.sql using the same secret fill as schedule-brain-notifications-cron.mjs. Confirm cron.job has brain-sku-score-nightly.

Exit when: the job row exists and is active.
Do not: print the secret; call a marketplace.
```

## Phase 11 - Live score evidence (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/sku-score phase 11. SOLO.

Do: Run mode score once (admin or the new cron). Record in the README: history row count, one do-not-list why.excluded, and that a dry_run wrote zero rows. Confirm a single decision row for the run.

Exit when: those three facts are in the README.
Do not: write to eBay; insert one decision per SKU.
```

## Phase 12 - Runbook

```text
Do KK brain/sku-score phase 12.

Read: plan README including the tuning table; PHASES phase 12.

Do: Write docs/ops/brain-sku-score.md. Include the coefficients version, the light class, the 70 percent heavy-throttle note (this job keeps running), do-not-list behavior, and that site and Amazon scores are null on purpose. Link it from the plan README.

Exit when: the runbook exists and is linked; phase 12 Done.
Do not: change weights without a new recorded read-only pass.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Indexes + plan close (solo)

```text
Do KK brain/sku-score phase 13. SOLO.

Read: this plan README and PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done, including the cron row and the live score note. Set Status Done (date) on this README, both plan indexes, and the roadmap row.

Exit when: all four say Done (date); phase 13 Done.
Do not: close if the nightly job or the evidence note is missing.
Stop.
```
