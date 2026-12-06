# KK Brain trust and seatbelts — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/trust-and-seatbelts phase N`.

Hard rules for every block: never call eBay, Amazon, or TikTok, never apply migrations or deploy, never schedule cron, never spend money, never commit or push to main, never print secrets. Phases 8, 9, 10, and 11 are gated: workers do not run them. Auto runs those with Justin's go.

---

## Phase 1 - Promote + findings

```text
Do KK brain/trust-and-seatbelts phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 09); docs/plans/brain/04-safe-acts/README.md; supabase/functions/brain-safe-act/index.ts (DAILY_CAP); supabase/migrations/20261117_brain_act_log.sql; supabase/functions/brain-ebay-pulse/index.ts (cron auth); scripts/supabase/brain-notifications-cron.sql; confirm supabase/functions/_shared/brainLog.ts exists.

Do: If plan 05 is not Done or brainLog.ts is missing, stop and leave this plan Not started. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. In the README under "Phase 1 findings", record the cap rule (applied + undone, America/New_York), the 7 AM job name, that brain_settings does or does not exist, and that this plan adds no edge function. Read only.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change code; call eBay; print secrets; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Settings migration file

```text
Do KK brain/trust-and-seatbelts phase 2.

Read: README decisions + Phase 1 findings; PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql.

Do: Add one migration with the next free date prefix creating public.brain_settings as a singleton (id int primary key default 1, check id = 1). Columns: acts_enabled boolean not null default true, act_type_enabled jsonb not null, daily_caps jsonb not null, fail_streak_limit int not null default 3, usage_week_pct numeric null, usage_entered_at timestamptz null, updated_at timestamptz not null default now(), updated_by uuid null. Seed one row: acts_enabled true, act_type_enabled {"ebay_qty_lower": true}, daily_caps {"ebay_qty_lower": 10}, fail_streak_limit 3. RLS on; revoke anon/public; grant authenticated SELECT only; admin select via COALESCE(public.is_admin(), false); service role all. create table if not exists. Comment the table.

Exit when: the file matches that RLS shape and the seed; phase 2 is Done.
Do not: apply it; grant UPDATE to authenticated; touch another table; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Governor helper

```text
Do KK brain/trust-and-seatbelts phase 3.

Read: README + PHASES phase 3; the phase 2 migration.

Do: Add supabase/functions/_shared/brainGovernor.ts. Read the singleton with the service client. If the query errors or the row is missing, return acts allowed false and heavy allowed false (fail closed). If usage_week_pct is null or >= 70, heavy is paused and light is still allowed. Export helpers for acts_enabled, per-act-type flag, daily cap, and fail_streak_limit. No eBay client. No new function folder.

Exit when: deno check passes for the helper; phase 3 is Done.
Do not: deploy; edit brain-safe-act; call a marketplace; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Safe-act seatbelts

```text
Do KK brain/trust-and-seatbelts phase 4. SOLO.

Read: README + PHASES phase 4; brain-safe-act/index.ts; brainGovernor.ts; brainLog.ts.

Do: Remove DAILY_CAP. Before any preview, confirm, or undo, read the governor. Refuse with a reason when settings are unreadable, acts_enabled is false, or that act type is disabled. Cap limit comes from daily_caps for ebay_qty_lower (missing key still refuses, it does not assume 10). After inserting a status failed row for a real write attempt, if the latest consecutive failed rows reach fail_streak_limit, set acts_enabled false, write a decision through brainLog.ts, and insert one health bell row. Add mode settings_update for an admin user: kill switch, flags, caps, usage_week_pct. If the decision-log write fails, do not update settings. List every new refusal code in the README.

Exit when: DAILY_CAP is gone; deno check passes; refusal codes are listed; phase 4 is Done.
Do not: deploy; call eBay; edit brain-ebay-pulse; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Heartbeat mode and cron file

```text
Do KK brain/trust-and-seatbelts phase 5.

Read: README Phase 1 findings + PHASES phase 5; brain-ebay-pulse/index.ts; scripts/supabase/brain-notifications-cron.sql; the brain_notifications columns in 20261116_brain_notifications.sql.

Do: Add mode heartbeat, authorized like the existing cron or admin path. It checks cron.job_run_details for job name brain-notifications-build-7am-et. If today in America/New_York has no succeeded run by 7:30 AM ET, insert one brain_notifications row (theme health, severity action, dedupe key for that date, title that the 7 AM build was missed). If the build succeeded, insert nothing. Write scripts/supabase/brain-heartbeat-cron.sql for 8:00 AM ET using the same DST-hour pattern and a placeholder for x-cron-secret. Comment the job as light. Do not put the real secret in the file.

Exit when: mode and SQL file exist; deno check passes; no secret in the file; phase 5 is Done.
Do not: schedule the job; deploy; add a new function; call eBay; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Security audit

```text
Do KK brain/trust-and-seatbelts phase 6.

Read: README + PHASES phase 6; every supabase/migrations/*brain*.sql; supabase/config.toml entries for brain-ebay-pulse and brain-safe-act; supabase/functions/send-push-notification/index.ts (auth only, do not copy keys).

Do: Write SECURITY-AUDIT.md in this plan folder. For each brain table: RLS on or not, who can select, anon revoked or not. For each brain function: verify_jwt and where auth is checked in code. Note send-push-notification has no in-code auth and no config.toml block, and that plan 11 owns the fix. Search brain function files for hardcoded keys or service-role strings and name the file if you find one. Never paste a secret value.

Exit when: the audit names each brain table and function; phase 6 is Done.
Do not: print secrets; change live grants; deploy; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Restore script and password checklist

```text
Do KK brain/trust-and-seatbelts phase 7.

Read: README + PHASES phase 7; the brain table names from phase 1 and the migration.

Do: Write RESTORE-DRILL.sql and DB-PASSWORD-ROTATION.md in this folder. The SQL describes a dump of the brain tables to a path outside the repo, a row-count check, and a restore inside a transaction that rolls back. The checklist is the Supabase dashboard password rotation steps with blanks, no password. Say in the checklist that plan close does not wait on the rotation.

Exit when: both files exist and contain no password or key; phase 7 is Done.
Do not: rotate the password; run the drill; commit a dump; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Apply and deploy

```text
Do KK brain/trust-and-seatbelts phase 8. SOLO.
Not dispatched to workers. Auto runs this with Justin's go: confirm this plan adds no new edge function (the 2026-12-05 function-count 402 deleted run-migration, run-migration-inventory, and db-check), apply the brain_settings migration, deploy brain-safe-act and brain-ebay-pulse, and record that unauthenticated calls get 401 and that admin SELECT is the only authenticated grant. Do not run a marketplace act and do not schedule the heartbeat yet.
```

## Phase 9 - Schedule heartbeat cron

```text
Do KK brain/trust-and-seatbelts phase 9. SOLO.
Not dispatched to workers. Auto runs this with Justin's go: schedule the 8:00 AM ET heartbeat from scripts/supabase/brain-heartbeat-cron.sql using the existing cron-secret mechanism. Confirm the cron.job row is active. Record the job name in the README. Do not print the secret and do not change the 7 AM job.
```

## Phase 10 - Restore drill

```text
Do KK brain/trust-and-seatbelts phase 10. SOLO.
Not dispatched to workers. Auto runs this with Justin's go: follow RESTORE-DRILL.sql. Keep the dump outside git. Record before and after row counts in EVIDENCE.md. Roll back. Do not replace production and do not print credentials.
```

## Phase 11 - Kill-switch and heartbeat evidence

```text
Do KK brain/trust-and-seatbelts phase 11. SOLO.
Not dispatched to workers. Auto runs this with Justin's go and no marketplace write: turn acts_enabled off, show brain-safe-act refuses, turn it back to the seed (ebay_qty_lower on, cap 10). Call the heartbeat mode read-only and record the result in EVIDENCE.md. Leave the kill switch on for ebay_qty_lower when finished.
```

## Phase 12 - Ops runbook

```text
Do KK brain/trust-and-seatbelts phase 12.

Read: README, EVIDENCE.md, SECURITY-AUDIT.md, RESTORE-DRILL.sql, DB-PASSWORD-ROTATION.md.

Do: Write RUNBOOK.md in this folder: how to read the switch, how usage is entered, what a health bell item means, how to see the 8 AM job, and links to the audit and evidence.

Exit when: the runbook exists and links the evidence; phase 12 is Done.
Do not: deploy; change live settings; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Indexes + plan close

```text
Do KK brain/trust-and-seatbelts phase 13. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done, including the four gated phases. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 13 is Done.
Do not: mark Done with a gated phase still open; start another plan's code.
Stop.
```
