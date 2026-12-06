# KK Brain learning loop — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/learning-loop phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs; never apply migrations or deploy; never spend money; never commit or push to main; never print secrets. Phases 7, 8, 9, and 10 are gated. Workers do not run them. Do not set auto_revert true. The evaluator is light.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/learning-loop phase 1. SOLO.

Read: docs/plans/brain/07-learning-loop/README.md and PHASES phase 1; Status lines in 05-decision-log and 06-sku-score READMEs; docs/plans/brain/01-foundation/REVIVE-CHECKLIST.md (windows); supabase/functions/brain-safe-act/index.ts undo section; supabase/functions/_shared/brainPulseSensors.ts ctr-gap-note.

Do: Append Phase 1 findings. State that undo exists only for ebay qty, that impressions are unwired, and that brain_settings is not in migrations. Mark indexes Active only if both 05 and 06 Status start with Done. Leave Auto-chain off. Otherwise leave phase 1 Not started.

Exit when: findings are in the README; phase 1 is Done only if 05 and 06 are Done and indexes are Active.
Do not: add a function; call eBay; enable auto-revert.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Experiments migration file

```text
Do KK brain/learning-loop phase 2.

Read: plan README column list; PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql.

Do: Write one migration, prefix confirmed free. public.brain_experiments with sku, platform, lever, hypothesis, change_text, status, outcome, baseline_snapshot_id, decision_id, started_at, window_days, window_ends_at, stretch_reason, metrics_before, metrics_after, harm, revert_eligible, relaunch_week, package, revive_step, skips, next_action, policy_flags, created_at. Status check includes proposed, active, kept, reverted, inconclusive, skipped. Outcome check: keep, revert, inconclusive, null allowed. Partial unique index on sku where status in (proposed, active). skips default empty array. RLS matches the act log: admin select via COALESCE(public.is_admin(), false), service role all, revoke anon and public, authenticated SELECT only.

Exit when: the file contains every plan 08 column named in the README; phase 2 Done.
Do not: apply it; edit pulse.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Experiment rules module

```text
Do KK brain/learning-loop phase 3.

Read: plan README windows, harm rule, and decision-status map; PHASES phase 3; _shared/brainLog.ts.

Do: Add supabase/functions/_shared/brainExperiment.ts. Export windowFor: image 10, title 14, price and ads and bundle and ship_offer 21. Season and supplier return no window. Stretch only when impressions is a number; otherwise set stretch_reason impressions_unwired and add zero days. Harm when single-line finance-complete profit per unit is under 0, or when both ctr values exist and the new one is under half the baseline. proposeExperiment refuses do-not-list not exactly false, refuses a second open row for the sku, and refuses the same sku + platform + lever + change_text after outcome revert. Relaunch is lever relaunch, relaunch_week true, one row. autoRevertAllowed returns false unless brain_settings.acts_enabled is readable and true. It must not call fetch or brain-safe-act. Map outcomes to decision statuses as in the README.

Exit when: deno check passes; phase 3 Done.
Do not: deploy; call a marketplace.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Harm notes (read-only)

```text
Do KK brain/learning-loop phase 4. SOLO.

Read: plan README harm rule; PHASES phase 4; v_ebay_order_profit and v_ebay_product_recent_sales column lists in the migrations named by the README.

Do: SELECT-only count of single-line finance-complete eBay orders in the last 30 days whose ebay_net_profit_cents is under 0. Write the count and the harm rule into the plan README. Insert nothing.

Exit when: the README has that count from the query; if the DB cannot be read, leave the phase Not started.
Do not: create an experiment; call eBay.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Wire mode evaluate

```text
Do KK brain/learning-loop phase 5. SOLO.

Read: plan README; PHASES phase 5; brain-ebay-pulse/index.ts; brainExperiment.ts; brainLog.ts.

Do: Add mode evaluate. Auth matches mode store. Find active experiments whose window_ends_at has passed. Write metrics_after, outcome, and one light decision per closure using the README status map. If none are due, write nothing. dry_run writes nothing. Ignore auto_revert true unless autoRevertAllowed is true, and do not call brain-safe-act in this plan even then: record the outcome only. Leave mode score and mode store working.

Exit when: deno check passes; phase 5 Done.
Do not: deploy; call eBay; insert a decision when nothing is due.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Cron SQL file

```text
Do KK brain/learning-loop phase 6.

Read: scripts/supabase/brain-notifications-cron.sql; PHASES phase 6.

Do: Write scripts/supabase/brain-experiment-eval-cron.sql. Job brain-experiment-eval-daily. UTC hours 7 and 8, guard America/New_York hour equal to 3. Body {"mode":"evaluate","auto_revert":false}. Comment: light. Placeholder __CRON_SECRET__ only.

Exit when: the file exists, auto_revert is false, and no live secret is present; phase 6 Done.
Do not: schedule it; deploy.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Apply migration (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/learning-loop phase 7. SOLO.

Do: Apply the experiments migration. Confirm the partial unique index and that anon has no grant.

Exit when: the table is live and a non-admin select returns no rows.
Do not: deploy; insert a sample experiment; print secrets.
```

## Phase 8 - Deploy pulse (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/learning-loop phase 8. SOLO.

Do: Deploy brain-ebay-pulse only. Confirm unauthenticated POST returns 401. Do not add a function.

Exit when: 401 holds.
Do not: schedule the cron; call eBay; pass auto_revert true.
```

## Phase 9 - Schedule cron (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/learning-loop phase 9. SOLO.

Do: Schedule brain-experiment-eval-daily from the SQL file. Read the stored command back and confirm auto_revert is false.

Exit when: the cron.job row exists and the body still disables auto-revert.
Do not: print the secret; flip the flag.
```

## Phase 10 - Evaluate evidence (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/learning-loop phase 10. SOLO.

Do: Call mode evaluate with dry_run true. Record the due count and confirm zero experiment and decision rows were written. Confirm the cron body is unchanged.

Exit when: those facts are in the plan README.
Do not: create a live experiment; call eBay; call brain-safe-act.
```

## Phase 11 - Runbook

```text
Do KK brain/learning-loop phase 11.

Read: plan README; PHASES phase 11.

Do: Write docs/ops/brain-learning-loop.md. Windows, harm rule, failed-pattern key, one open experiment per SKU, relaunch as one row, and why auto-revert stays off until plan 09. Link it from the plan README.

Exit when: the runbook exists and is linked; phase 11 Done.
Do not: describe a live undo as if this plan performs it.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Indexes + plan close (solo)

```text
Do KK brain/learning-loop phase 12. SOLO.

Read: this plan README and PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-11 are Done and auto_revert is still false. Set Status Done (date) on this README, both plan indexes, and the roadmap row.

Exit when: all four say Done (date); phase 12 Done.
Do not: close if the migration is unapplied or auto_revert was enabled.
Stop.
```
