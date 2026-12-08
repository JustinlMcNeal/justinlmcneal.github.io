# KK Brain decision log — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/decision-log phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs; never apply migrations or deploy; never spend money; never commit or push to main; never print secrets. Phases 11, 12, 13, and 14 are gated: Cursor Auto runs them under the standing go in the README, right after phase 10 is Done. Workers do not run them. Phases 3, 4, 5 may run together; so may 6, 7, 9. Do not run phase 8 beside phase 7.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/decision-log phase 1. SOLO.

Read: docs/plans/brain/05-decision-log/README.md and PHASES.md phase 1; docs/plans/brain/04-safe-acts/README.md (Status) and EVIDENCE.md phase 7; supabase/migrations/20261116_brain_notifications.sql; supabase/migrations/20261117_brain_act_log.sql; supabase/functions/brain-ebay-pulse/index.ts (mode store); supabase/functions/brain-safe-act/index.ts (inserts, acted_at update, multi-line confirm); js/shared/adminNav.js (function mark); supabase/functions/_shared/brainPulseUtils.ts (PulsePackage shape); supabase/config.toml.

Do: Append "Phase 1 findings" to the plan README. Record: real columns on the bell and act tables; where dismissed_at and acted_at are written; how confirm handles several variant lines; whether the pulse package has a per-sensor health flag (this decides whether phase 8 may use the cleared rule); the count of [functions. entries; whether migration prefixes 20261208, 20261209, 20261210 are unused. If any README lock contradicts the code, write the conflict in the findings and stop for the owner; do not edit the locks. Mark this plan README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active only if plan 04 Status starts with Done. Leave Auto-chain on: the owner ordered it on 2026-12-07 and no phase turns it off. If 04 is not Done, do not mark indexes and do not mark phase 1 Done.

Exit when: findings are in the README; phase 1 is Done only if 04 is Done and the indexes are Active.
Do not: edit function code; apply SQL; call a marketplace; turn Auto-chain off.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Schema migration file

```text
Do KK brain/decision-log phase 2.

Read: plan README (locked decisions, data model, Phase 1 findings); PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql for the RLS pattern.

Do: Write supabase/migrations/20261208_brain_decisions.sql (header says NOT APPLIED; Auto applies it in phase 11). Create public.brain_decisions with: id uuid pk default gen_random_uuid(), ts timestamptz not null default now(), actor text not null, sku text, platform text, lever text not null, proposal text, rationale text, status text not null default 'proposed' with a check of proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired, status_note text, metrics_before jsonb not null default '{}', metrics_after jsonb not null default '{}', policy_flags jsonb not null default '{}', usage_class text not null check light or heavy, notification_id uuid, dedupe_key text, issue_key text, is_test boolean not null default false, decided_at timestamptz, decided_by uuid, updated_at timestamptz not null default now(). Unique partial index on dedupe_key where not null. Indexes on (sku, ts desc), (issue_key, ts desc), (status, ts desc), notification_id. Create public.brain_decision_events (id, decision_id references brain_decisions with no cascade, ts default now(), from_status null, to_status not null, by_user uuid, note text) with an index on (decision_id, ts). Create public.brain_metric_snapshots (id, decision_id, sku, platform, captured_at default now(), window_label, metrics jsonb, source). Add nullable decision_id uuid (plain uuid, no FK) plus an index on brain_notifications and on brain_act_log, using ADD COLUMN IF NOT EXISTS. Create v_brain_decisions_recent and v_brain_decisions_open WITH (security_invoker = true): recent covers the last 90 days, excludes is_test, adds repeat_days (count of distinct days with the same issue_key and sku in the prior 30 days); open covers proposed and approved, excludes is_test, adds days_open. RLS on all three tables copied from the act-log migration: admin select via COALESCE(public.is_admin(), false), service role all, revoke from PUBLIC and anon, revoke all from authenticated then grant SELECT only. Revoke anon and public on both views, grant SELECT to authenticated. Use IF NOT EXISTS and DROP POLICY IF EXISTS so re-apply is safe.

Exit when: the file exists, matches that RLS pattern, and phase 2 is Done.
Do not: apply it; edit functions; add triggers or backfill here.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Triggers migration file

```text
Do KK brain/decision-log phase 3.

Read: plan README (Legal moves, Events, Bell triggers, Expiry locks); PHASES phase 3; the phase 2 migration.

Do: Write supabase/migrations/20261209_brain_decisions_triggers.sql (header NOT APPLIED). (a) Function and BEFORE INSERT OR UPDATE trigger brain_decisions_guard: on UPDATE of status, reject any move not in the README table by raising an exception naming from and to; set updated_at; set decided_at the first time status leaves proposed; set decided_by to auth.uid() when not null. (b) AFTER INSERT OR UPDATE OF status trigger that inserts into brain_decision_events (from_status null on insert) copying status_note and auth.uid(). (c) AFTER INSERT trigger on brain_notifications: when NEW.decision_id is not null, update brain_decisions set notification_id = NEW.id where id = NEW.decision_id and notification_id is null. (d) AFTER UPDATE OF dismissed_at, acted_at trigger on brain_notifications: when dismissed_at goes from null to not null and decision_id is set, move that decision proposed to dismissed (note owner_dismiss); when acted_at goes from null to not null, move proposed to approved (note owner_act_link). Do nothing if the decision is already past proposed. Wrap the body in BEGIN ... EXCEPTION WHEN OTHERS THEN RAISE WARNING so a logging fault can never block the owner. (e) Function public.brain_expire_open_decisions(p_today date, p_live_issue_keys text[], p_apply_cleared boolean) returning integer: set status expired (note aged_out or cleared) for proposed rows with ts older than 14 days, and, only when p_apply_cleared is true, proposed rows with ts before p_today whose issue_key is not in p_live_issue_keys; skip is_test rows; return the count. All SECURITY DEFINER functions use SET search_path = public. REVOKE EXECUTE on the RPC from PUBLIC, anon and authenticated; GRANT to service_role only. Use CREATE OR REPLACE and DROP TRIGGER IF EXISTS so re-apply is safe.

Exit when: the file exists; each definer function has a fixed search_path; the bell trigger cannot raise; phase 3 Done.
Do not: apply it; edit adminNav.js; let the guard allow a move outside the README table.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Backfill migration file

```text
Do KK brain/decision-log phase 4.

Read: plan README (Backfill, Test data, Known bad row locks); PHASES phase 4; the phase 2 migration; supabase/migrations/20261116_brain_notifications.sql and 20261117_brain_act_log.sql.

Do: Write supabase/migrations/20261210_brain_decisions_backfill.sql (data only, header NOT APPLIED, safe to re-run). Step 1: insert one brain_decisions row per brain_notifications row with decision_id null: actor backfill, usage_class light, lever from the theme (use a CASE with an other fallback), sku, platform ebay, proposal from title, rationale from detail, ts = the bell created_at, dedupe_key = the bell dedupe_key, issue_key = payload->>'item_id', is_test = dedupe_key ILIKE '%smoke%', metrics_before = jsonb with severity and item_id only, status proposed. ON CONFLICT (dedupe_key) DO NOTHING (match the partial unique index). Step 2: stamp decision_id on those bell rows by dedupe_key. Step 3: for the same decisions, set status through the guard in this order so events are written: dismissed when dismissed_at is set; approved then acted when any act row for that notification is applied; reverted when every applied row has an undone row pointing at it; failed when the only non-previewed rows are failed; approved when acted_at is set with no act rows. Step 4: stamp decision_id on brain_act_log rows (all non-previewed) via notification_id. Step 5: set policy_flags.needs_reconcile = true on decisions whose act rows have an error containing no_op or matched. Skip previewed rows entirely. Do not use now() for any ts. Do not write buyer text.

Exit when: the file exists; re-running it adds zero rows by inspection; previewed rows are skipped; phase 4 Done.
Do not: apply it; edit or delete any source row.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Core logic, helper and self-test

```text
Do KK brain/decision-log phase 5.

Read: plan README (Helper, Status, Legal moves, Metrics locks); PHASES phase 5; the phase 2 migration; supabase/functions/_shared/brainPulseUtils.ts for theme names.

Do: Add supabase/functions/_shared/brainLogCore.ts with no imports: exported STATUSES, LEGAL_MOVES, canMove(from, to), leverForTheme(theme) with an other fallback, issueKeyFromItemId(id), buildProposalRow(notificationRow, actor), buildActMetrics(before, after). Add supabase/functions/_shared/brainLog.ts that imports the core with an explicit .ts path and a supabase client type, exporting insertDecision (requires actor, lever, usage_class light or heavy; upserts on dedupe_key with ignoreDuplicates and returns the id of the new or existing row), ensureDecisionForNotification(notification) (finds decision_id, or inserts keyed by the bell dedupe_key, and stamps the bell row), transitionDecision(id, to, note) (checks canMove first and throws a clear error), recordSnapshot(decisionId, label, metrics, source). Add scripts/brain/brain-log-selftest.mjs that imports the core and asserts with node:assert: every legal move passes; dismissed to acted, acted to proposed, expired to approved, reverted to acted all fail; an unknown status is rejected; a missing usage_class is rejected; the same notification yields the same dedupe_key twice; unknown themes map to other. Print one line per check and exit non-zero on failure.

Exit when: node scripts/brain/brain-log-selftest.mjs exits 0; the helper has no secrets and no marketplace import; phase 5 Done.
Do not: deploy; edit brain-ebay-pulse or brain-safe-act; add a package dependency.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Wire safe-act

```text
Do KK brain/decision-log phase 6. SOLO against other plans (this plan's phases 7 and 9 may run beside it).

Read: plan README (One decision per lifecycle, acted means verified, Metrics, Snapshots, Fail mode locks); PHASES phase 6; supabase/functions/brain-safe-act/index.ts in full; _shared/brainLog.ts and brainLogCore.ts; docs/plans/brain/04-safe-acts/EVIDENCE.md phase 7 (eBay writes can error and still apply).

Do: In confirm, read the bell row's decision_id, or call ensureDecisionForNotification when it is null. If neither works, refuse with reason decision_unavailable and do not call the qty path. Move the decision to approved before the qty call (retry after failed is legal). Stamp decision_id on every brain_act_log row written. After the write, make ONE read-only post-write offer GET using the same read the act already uses before the write (readLiveOfferQty or its variation equivalent); never add a write or any other new eBay call. Set metrics_after and move the decision: read-back equals target means acted with verify_source=recheck, even if the patch errored; read-back call fails but the sync status is success means acted with verify_source=patch_ok; read-back call fails and the patch errored means inconclusive; read-back mismatch (qty != target) means failed; put the reason in status_note. Write two brain_metric_snapshots rows per line (act_before, act_after, source live_read). Pass the decision id in the sync context so the sync run traces back. In undo, move acted to reverted only when every applied row for that decision is undone; otherwise leave acted and say partial in status_note. Preview and every refusal write no decision. List decision_unavailable in the README refusal list. Do not change plan 04 eligibility rules, the daily cap, the do-not-list check, or lower-only.

Exit when: the file type-checks or passes a node syntax check; the fail-closed branch is visible in code; phase 6 Done.
Do not: deploy; make a live eBay call (the post-write GET is written in code only in this phase); raise quantity; touch another act type; edit brain-ebay-pulse.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Wire pulse store

```text
Do KK brain/decision-log phase 7. SOLO against other plans (this plan's phases 6 and 9 may run beside it).

Read: plan README (Idempotency, Issue key, Fail mode, Metrics locks); PHASES phase 7; supabase/functions/brain-ebay-pulse/index.ts mode store; _shared/brainLog.ts and brainLogCore.ts; _shared/brainPulseUtils.ts buildNotificationRows.

Do: For mode store only, after building bell rows: build proposal rows with buildProposalRow (actor pulse, status proposed, light, dedupe_key equal to the bell key, issue_key, metrics_before with severity and item_id); upsert decisions with ignoreDuplicates; read ids back by dedupe_key; set decision_id on the bell rows; upsert the bell as today; then update decision_id on any existing bell row that has none. If the decision step fails, still store the bell, leave decision_id null, log the error, and add decision_errors to the JSON (proposals fail open). preview and dry_run insert nothing and add would_log to the JSON. Email behavior and the 401 gate are unchanged.

Note (Justin, 12:53 PM ET 2026-12-07, option 2): `brain_decisions_dedupe_key_uidx` is a non-partial unique index, so `ON CONFLICT (dedupe_key)` / PostgREST `onConflict: "dedupe_key"` works. `insertDecision` is a plain upsert on that key. NULLs stay allowed (Postgres unique treats them as distinct).

Exit when: the file type-checks or passes a node syntax check; reading the code shows a second run adds zero decisions; phase 7 Done.
Do not: deploy; send email; call eBay; change sensors, themes or severity rules; edit brain-safe-act.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Expiry in store

```text
Do KK brain/decision-log phase 8. SOLO against other plans; run after phase 7, never beside it.

Read: plan README (Expiry lock and the Phase 1 finding about sensor health); PHASES phase 8; the phase 3 migration RPC; brain-ebay-pulse mode store as edited in phase 7.

Do: After the store step, call rpc brain_expire_open_decisions with today's Eastern date, today's emitted issue keys, and p_apply_cleared = false always. Always run it so the 14-day age rule applies, including on a non-actionable day. Phase 1 found no per-sensor health flag, so the cleared rule stays off. Add expired_count to the JSON. If the RPC errors, log and continue; store must still succeed. Do not expire approved rows. Do not run in preview or dry_run.

Exit when: type check or node syntax check passes; the cleared rule is off; phase 8 Done.
Do not: deploy; expire on a sensor error; add a function.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - SQL tests, drift checks, rollback

```text
Do KK brain/decision-log phase 9.

Read: plan README (Legal moves, Bell triggers, Known bad row, Rollback locks); PHASES phase 9; the three migration files.

Do: Write scripts/supabase/brain-decisions-selftest.sql: one DO block that inserts a synthetic bell row (key containing smoke) and a linked decision (is_test true), asserts the guard rejects dismissed to acted, asserts brain_decision_events gained exactly one row per legal move, asserts setting dismissed_at on the bell row moves the decision proposed to dismissed, asserts a duplicate dedupe_key insert is ignored by ON CONFLICT, asserts the expire RPC skips is_test rows, then ends with RAISE EXCEPTION 'brain_decisions_selftest_passed' so everything rolls back. Failures must raise a different message. Write scripts/supabase/brain-decisions-check.sql with SELECT-only checks: decisions by status and is_test; bell rows with null decision_id; act rows with null decision_id that are not previewed; acted decisions with no applied act row; applied act rows whose decision is not acted or reverted; decisions flagged needs_reconcile; proposed decisions with no bell row older than 1 hour; proposed decisions older than 14 days. Each check is a separate labelled query with an expected value in a comment. Write scripts/supabase/brain-decisions-rollback.sql that drops triggers, functions, views, the two decision_id columns, and the three tables in reverse dependency order, with a header saying run only on owner request and that bell and act data are untouched.

Exit when: three files exist; the check file has no INSERT, UPDATE, DELETE or DDL; the self-test ends with the rollback exception; phase 9 Done.
Do not: run any of them on live; apply a migration.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Runbook

```text
Do KK brain/decision-log phase 10.

Read: plan README; PHASES phase 10; the three migrations, brainLog.ts, and the three scripts/supabase/brain-decisions-*.sql files.

Do: Write docs/ops/brain-decision-log.md covering: the eight statuses and legal moves; how an admin reads v_brain_decisions_recent and v_brain_decisions_open; how a bell dismiss or Act-link click moves a decision; backfill rules and the is_test and needs_reconcile flags; the fail-open (proposals) versus fail-closed (marketplace writes) split; how to run the self-test and the check SQL; the rollback file and what it keeps; how plans 06, 07 and 39 must filter NOT is_test; and that phases 11 to 14 are run by Cursor Auto under the standing go (no per-step approval). Link it from the plan README Links line.

Exit when: the runbook exists and is linked; phase 10 Done.
Do not: apply, deploy, or commit a secret.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Apply schema + triggers + self-test (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this under the standing go in the README (no per-step approval). Stop only on the README stop rules. SOLO.

Do KK brain/decision-log phase 11. SOLO.

Read: the schema and triggers migration files; scripts/supabase/brain-decisions-selftest.sql.

Do: Apply the schema file, then the triggers file, to the linked project (Supabase MCP apply_migration or the repo's apply script). Run the self-test SQL and require the exact message brain_decisions_selftest_passed. Run the Supabase security advisor and confirm no new warning on the three tables or two views. Confirm anon cannot select the views or tables. Record results in EVIDENCE.md under a phase 11 heading.

Exit when: tables, views and triggers are live; the self-test message was seen; RLS is on; no new advisor warning.
Do not: apply the backfill; deploy functions; run a live act. If the self-test fails, fix inside this plan and re-run; use the rollback file only if the schema is half-applied and unusable.
```

## Phase 12 - Apply backfill + reconcile (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this under the standing go in the README (no per-step approval). Stop only on the README stop rules. SOLO.

Do KK brain/decision-log phase 12. SOLO.

Read: the backfill migration; scripts/supabase/brain-decisions-check.sql; plan README Known bad row lock; plan 04 EVIDENCE phase 7.

Do: Apply the backfill file. Run the check SQL. Reconcile: set the decision for act row f034e9c2-... to inconclusive with status_note 'landed; mis-logged before 2026-12-07 safe-act fix'. For every other needs_reconcile decision, do a read-only comparison of after_qty with the cached eBay qty (v_inventory_channel_sync_candidates) and set inconclusive or leave failed, with a note. Confirm the synthetic bell row 0abfed56-... has is_test true. Re-run the backfill file and confirm it adds zero rows. Record counts in EVIDENCE.md under a phase 12 heading.

Exit when: every non-previewed row has a decision; smoke rows are is_test; every needs_reconcile row has a note; re-run adds zero.
Do not: deploy functions; edit source rows; run a live act; call eBay (cache reads only).
```

## Phase 13 - Deploy pulse and safe-act (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this under the standing go in the README (no per-step approval). Stop only on the README stop rules. SOLO.

Do KK brain/decision-log phase 13. SOLO.

Read: PHASES phase 13; supabase/config.toml entries for brain-ebay-pulse and brain-safe-act.

Do: Note the currently deployed version of each function in the plan README (so a revert is one redeploy of the previous commit). Deploy those two functions only with verify_jwt false (auth stays in code): supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt. Confirm an unauthenticated POST returns 401 for both. Confirm the config.toml function list is unchanged. Do not add a function.

Exit when: both 401 checks pass and the function list is unchanged.
Do not: call eBay; send email; run mode store; start plan 06.
```

## Phase 14 - Live evidence + smoke repeat (GATED)

```text
Not dispatched to workers. Auto (Cursor) runs this under the standing go in the README (no per-step approval). Stop only on the README stop rules. SOLO.

Do KK brain/decision-log phase 14. SOLO.

Read: scripts/supabase/brain-decisions-check.sql; docs/plans/brain/04-safe-acts/EVIDENCE.md phase 7 (the KK-0002-GREEN recipe); the plan README locks.

Do, in order, no approval needed: (1) Run the check SQL and a pulse dry_run; confirm dry_run adds zero decisions and every drift check is zero. (2) Run mode store twice; confirm the second run adds zero decisions and links any bell row that lacked one. (3) Insert a synthetic is_test bell row with a linked decision, set its dismissed_at, and show the decision is dismissed and has an event row. (4) Repeat the plan 04 smoke on KK-0002-GREEN: create the over-qty case (raise the offer 0 to 1), preview, confirm, then undo, then reset to 0. Show the decision moved proposed, approved, acted, reverted in brain_decision_events, two brain_metric_snapshots rows, act rows carrying decision_id, and the sync run tracing to the decision. Verify the final qty by read. (5) Re-confirm both functions return 401. Write queries and results to docs/plans/brain/05-decision-log/EVIDENCE.md. Mark the synthetic bell row is_test.

Exit when: EVIDENCE.md has the queries and results; every drift check returns zero; GREEN is back at qty 0.
Do not: send email; touch any other listing; leave GREEN raised; skip the final qty read.
```

## Phase 15 - Indexes + plan close (solo)

```text
Do KK brain/decision-log phase 15. SOLO.

Read: this plan README, PHASES and EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md; docs/plans/brain/ENDGAME.md plan 05 line; plans 38 and 39 README Scoreboard / Quality lines; docs/plans/brain/06-sku-score/README.md.

Do: Confirm phases 1-14 are Done and the downstream status lists (ENDGAME, plans 38 and 39) name the eight statuses. Add one line to plan 06's README that readers must filter NOT is_test. Set Status Done (date) on this plan README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row (table row and bullet if both exist).

Exit when: all four say Done (date); phase 15 Done.
Do not: mark Done if a gated phase is open or EVIDENCE.md is missing; start another plan's code.
Stop.
```
