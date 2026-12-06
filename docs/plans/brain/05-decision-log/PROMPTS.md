# KK Brain decision log — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/decision-log phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs; never apply migrations or deploy; never spend money; never commit or push to main; never print secrets. Phases 8, 9, and 10 are gated. Workers do not run them.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/decision-log phase 1. SOLO.

Read: docs/plans/brain/05-decision-log/README.md and PHASES.md phase 1; docs/plans/brain/04-safe-acts/README.md (Status); supabase/migrations/20261116_brain_notifications.sql; supabase/migrations/20261117_brain_act_log.sql; supabase/functions/brain-ebay-pulse/index.ts (mode store); supabase/functions/brain-safe-act/index.ts (inserts); supabase/config.toml function entries.

Do: Append "Phase 1 findings" to the plan README. Confirm whether brain_decisions already exists, the real columns on the bell and act tables, where rows are inserted, and the count of [functions. entries. Mark this plan README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active only if plan 04 Status starts with Done. Leave Auto-chain off. If 04 is not Done, do not mark indexes and do not mark phase 1 Done.

Exit when: findings are in the README; phase 1 is Done only if 04 is Done and the indexes are Active.
Do not: edit function code; apply SQL; call a marketplace; flip Auto-chain on.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Decisions migration file

```text
Do KK brain/decision-log phase 2.

Read: plan README (locked decisions and Phase 1 findings); PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql for the RLS pattern.

Do: Write one migration. Confirm the date prefix is unused. Create public.brain_decisions (id, ts, actor, sku, platform, lever, proposal, rationale, status, metrics_before, metrics_after, policy_flags, usage_class, notification_id, act_log_id) and public.brain_metric_snapshots (id, decision_id, sku, platform, captured_at, window_label, metrics jsonb, source). Status check: proposed, approved, acted, reverted, inconclusive. usage_class is not null and must be light or heavy. Backfill writes light. Add nullable decision_id on brain_notifications and brain_act_log. Indexes on (sku, ts) and decision_id. View v_brain_decisions_recent WITH (security_invoker = true), grant SELECT to authenticated, revoke anon and public. RLS on both tables: admin select via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only. Backfill in the same file, idempotent on decision_id is null: notifications -> proposed actor backfill; act applied -> acted; undone -> reverted; failed -> inconclusive; skip previewed.

Exit when: the file exists and matches that RLS pattern; phase 2 Done.
Do not: apply it; edit functions.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Decision helper

```text
Do KK brain/decision-log phase 3.

Read: plan README; PHASES phase 3; the phase 2 migration.

Do: Add supabase/functions/_shared/brainLog.ts. insertDecision requires actor, status, and usage_class (light or heavy) and returns the id. Reject unknown statuses. Document actors pulse, safe-act, and backfill in a short comment.

Exit when: deno check passes on the helper; phase 3 Done.
Do not: deploy; edit brain-ebay-pulse or brain-safe-act; print secrets.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Wire safe-act

```text
Do KK brain/decision-log phase 4. SOLO.

Read: plan README; PHASES phase 4; supabase/functions/brain-safe-act/index.ts; _shared/brainLog.ts.

Do: On confirm, insert a light decision (status approved, lever qty, actor safe-act) before any qty sync call. After the act, set the decision to acted, reverted, or inconclusive and store decision_id on the act row. Undo sets the decision to reverted. Preview writes no decision. If the insert fails, refuse and do not call the qty path. Do not change plan 04 eligibility rules.

Exit when: deno check passes; the fail-closed path is in the file; phase 4 Done.
Do not: deploy; call eBay; raise quantity.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Wire pulse store

```text
Do KK brain/decision-log phase 5. SOLO.

Read: plan README; PHASES phase 5; supabase/functions/brain-ebay-pulse/index.ts mode store; _shared/brainLog.ts; _shared/brainPulseUtils.ts buildNotificationRows.

Do: For mode store only, insert one light decision per new notification (actor pulse, status proposed, lever from the theme) and set decision_id. preview and dry_run insert none. If a decision insert fails, do not upsert that bell row. Leave email behavior unchanged.

Exit when: deno check passes; phase 5 Done.
Do not: deploy; send email; call eBay.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Check SQL file

```text
Do KK brain/decision-log phase 6.

Read: plan README backfill rules; PHASES phase 6.

Do: Write scripts/supabase/brain-decisions-check.sql. SELECT-only counts: decisions by status, bell rows with null decision_id, act rows with null decision_id whose status is not previewed.

Exit when: the file exists and has no INSERT, UPDATE, DELETE, or DDL; phase 6 Done.
Do not: run it on live; apply the migration.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Runbook

```text
Do KK brain/decision-log phase 7.

Read: plan README; PHASES phase 7; the migration and brainLog.ts.

Do: Write docs/ops/brain-decision-log.md. Cover the view name, backfill map, fail-closed rule, light usage class, and that apply and deploy are phases 8 and 9. Link it from the plan README.

Exit when: the runbook exists and is linked; phase 7 Done.
Do not: apply, deploy, or commit a secret.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Apply migration (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/decision-log phase 8. SOLO.

Read: the migration file and scripts/supabase/brain-decisions-check.sql.

Do: Apply the migration to the linked project. Run the check SQL. Record counts in the plan README.

Exit when: tables and the view exist, RLS is on, and backfill gaps are only previewed act rows.
Do not: deploy functions; run a live qty act; print secrets.
```

## Phase 9 - Deploy pulse and safe-act (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/decision-log phase 9. SOLO.

Read: PHASES phase 9; supabase/config.toml entries for brain-ebay-pulse and brain-safe-act.

Do: Deploy those two functions only, verify_jwt false, auth still in code. Confirm an unauthenticated POST returns 401. Do not add a function.

Exit when: both 401 checks pass and the config.toml function list is unchanged.
Do not: call eBay; send email; run mode store unless Justin asks.
```

## Phase 10 - Live evidence (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go. SOLO.

Do KK brain/decision-log phase 10. SOLO.

Read: the check SQL and the plan README backfill rules.

Do: Re-run the check SQL. Call brain-ebay-pulse mode preview or store with dry_run true and confirm it inserts no decision. Record the results in the plan README.

Exit when: dry_run added zero decisions and the README has the counts.
Do not: send email; call a marketplace; write a live qty act.
```

## Phase 11 - Indexes + plan close (solo)

```text
Do KK brain/decision-log phase 11. SOLO.

Read: this plan README and PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-10 are Done. Set Status Done (date) on this plan README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: all four say Done (date); phase 11 Done.
Do not: mark Done if a gated phase is open; start another plan's code.
Stop.
```
