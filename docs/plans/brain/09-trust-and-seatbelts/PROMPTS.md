# KK Brain trust and seatbelts — prompts

**Every** `PHASES.md` row has a paste-ready block. Chat slug: `Do KK brain/trust-and-seatbelts phase N`.

Hard rules across all phases (1–14): never call eBay, Amazon, TikTok, or social APIs; never spend money; never send email/push to customers; never commit or push to `main`; never print secrets; never run `supabase db push` (MCP-applied migration timestamps differ from local filenames); never require `deno` (Node 24 runs `.ts` directly, and never use `node:*` imports under `supabase/functions/`). Heartbeat and governor work is **light**.

Phases 1–8 never apply SQL, deploy functions, or schedule crons. Phases 9–12 are **GATED** with `**Auto-run-gated:** on` (owner standing go 2026-12-07 — internal DB/Edge/cron only; Smojo executes them sequentially via local CLI + `scripts/supabase/brain-exec-sql.mjs` + `scripts/supabase/invoke-brain-pulse.mjs`, and marks the phase `Blocked (<reason>)` via `mark-phase.ps1` without `-Chain` if any check fails).

---

## Phase 1 - Promote + findings

```text
Do KK brain/trust-and-seatbelts phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 09); docs/plans/brain/04-safe-acts/README.md; docs/plans/brain/05-decision-log/README.md; supabase/functions/_shared/brainLogCore.ts; supabase/functions/_shared/brainLog.ts; supabase/functions/_shared/amazonAuthUtils.ts (requireAdminJson / decodeJwtRole); supabase/functions/brain-safe-act/index.ts (DAILY_CAP, countActsToday, failed no_op/dry_run/live_patch_disabled rows, undo path); supabase/functions/brain-ebay-pulse/index.ts (Mode union, runAllSensors line, cron auth); supabase/migrations/20261116_brain_notifications.sql; supabase/migrations/20261117_brain_act_log.sql; supabase/migrations/20261208_brain_decisions.sql; supabase/migrations/20261209_brain_decisions_triggers.sql; scripts/supabase/brain-decisions-check.sql; scripts/supabase/brain-notifications-cron.sql; scripts/supabase/dbConnect.mjs; supabase/config.toml (schemas + [functions.*] count).

Do: If plan 04 or plan 05 Status does not start with Done, or _shared/brainLogCore.ts or _shared/brainLog.ts is missing, stop and leave this plan Not started. Otherwise append "## Phase 1 findings" to README.md recording: (1) cap rule (applied + undone today in America/New_York), (2) non-write failed prefixes in brain_act_log (no_op:, dry_run:, live_patch_disabled:), (3) brainLogCore.ts validateDecisionInsert rule (new decisions start at proposed or approved only) + zero-null-decision drift check in brain-decisions-check.sql, (4) 7 AM job name brain-notifications-build-7am-et + PostgREST public-only schemas + 6 AM EST 0-row DST guard + async net._http_response, (5) current Mode union in brain-ebay-pulse/index.ts (preserve score/evaluate/revive path), (6) that requireAdminJson currently trusts unverified decodeJwtRole === "service_role" (Phase 7 hardens it), (7) config.toml [functions.*] count (no new function), and (8) that brain_settings does not exist yet and migration prefix 20261222 is free. Mark README.md, docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md Active. Preserve `**Auto-chain:** on` and `**Auto-run-gated:** on`.

Exit when: Phase 1 findings are in README.md; all four indexes are Active; phase 1 is Done.
Do not: change code; apply SQL; call eBay; print secrets; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 1 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 2 - Settings & health RPC migration

```text
Do KK brain/trust-and-seatbelts phase 2. SOLO.

Read: README.md Decisions / locked + Phase 1 findings; PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql; supabase/migrations/20261209_brain_decisions_triggers.sql; scripts/supabase/brain-notifications-cron.sql.

Do: Write supabase/migrations/20261222_brain_settings.sql (header marked NOT APPLIED, idempotent IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS):
1) Singleton table public.brain_settings: id integer primary key default 1 check (id = 1), acts_enabled boolean not null default true, act_type_enabled jsonb not null default '{"ebay_qty_lower": true}'::jsonb check (jsonb_typeof(act_type_enabled) = 'object'), daily_caps jsonb not null default '{"ebay_qty_lower": 10}'::jsonb check (jsonb_typeof(daily_caps) = 'object'), fail_streak_limit integer not null default 3 check (fail_streak_limit between 1 and 20), streak_reset_at timestamptz not null default now(), usage_week_pct numeric(5,2) null check (usage_week_pct is null or (usage_week_pct >= 0 and usage_week_pct <= 100)), usage_entered_at timestamptz null, updated_at timestamptz not null default now(), updated_by uuid null.
2) Seed id = 1 with ON CONFLICT (id) DO NOTHING: acts_enabled true, act_type_enabled '{"ebay_qty_lower": true}', daily_caps '{"ebay_qty_lower": 10}', fail_streak_limit 3.
3) RLS copied from 20261117_brain_act_log.sql: ENABLE ROW LEVEL SECURITY, REVOKE ALL from PUBLIC, anon, authenticated, GRANT SELECT to authenticated, GRANT ALL to service_role, admin select policy via COALESCE(public.is_admin(), false), service_role all policy.
4) SECURITY DEFINER function public.brain_check_morning_pulse_health(p_check_at timestamptz default now()) returns jsonb (SET search_path = public, REVOKE EXECUTE from PUBLIC, anon, authenticated, GRANT EXECUTE to service_role): compute ET timestamp/date at p_check_at; if ET time < 07:30:00 return {ok:true, et_date, before_window:true, healthy:true, reason:'before_0730_et'}; else check cron.job has active brain-notifications-build-7am-et, cron.job_run_details has a run on et_date at ET hour = 7 with status = 'succeeded' and return_message LIKE '1 row%' (ignoring the 6 AM EST 0-row DST guard run), and (when to_regclass('net._http_response') is not null) net._http_response since today's 7 AM ET start has status_code = 200, not coalesce(timed_out,false), and a strict `CASE WHEN content IS NOT NULL AND left(ltrim(content), 1) = '{' AND pg_input_is_valid(content, 'jsonb') THEN (content::jsonb ->> 'ok') = 'true' AND (content::jsonb ->> 'mode') = 'store' AND (content::jsonb ->> 'dry_run') = 'false' AND (content::jsonb ->> 'created_for_date') = v_et_date::text ELSE false END` check (so Postgres never evaluates `content::jsonb` on HTML/non-JSON bodies; fallback: non-smoke brain_notifications rows exist for created_for_date = et_date).

Exit when: 20261222_brain_settings.sql exists and matches every schema, RLS, seed, and RPC grant lock; phase 2 is Done.
Do not: apply it; grant authenticated UPDATE; expose cron/net schemas; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 2 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 3 - Governor core, Node test & helper

```text
Do KK brain/trust-and-seatbelts phase 3. Parallel A (touch ONLY _shared/brainGovernorCore.ts, _shared/brainGovernor.ts, and scripts/brain/brain-governor-selftest.mjs — do NOT edit README.md).

Read: README.md Decisions + Downstream contract; PHASES phase 3; supabase/migrations/20261222_brain_settings.sql; supabase/functions/_shared/brainLogCore.ts; supabase/functions/_shared/brainLog.ts; supabase/functions/_shared/brainPulseUtils.ts (easternDateKey).

Do:
1) Add supabase/functions/_shared/brainGovernorCore.ts (erasable TypeScript ONLY — no enum, namespace, or parameter properties, zero Deno/ESM URL imports): parseGovernorSettings (null/error/non-object -> settingsReadable:false, actsAllowed:false, heavyAllowed:false, lightAllowed:true), checkActGate (settings_unavailable, kill_switch_off, act_type_disabled, daily_cap_unconfigured when key missing/non-int/<0 — never default to 10, daily_cap_reached including optional _global cap), isHeavyAllowed (false when unreadable, null, or >= 70; lightAllowed stays true; usageStale when usage_entered_at null or > 7d), isFlagEnabled, isRealWriteFailureRow + countConsecutiveWriteFailures (ignores previewed, rows < streak_reset_at, and failed rows whose error starts with no_op:, dry_run:, or live_patch_disabled:; resets on applied or undone), and validateAndMergeSettingsPatch (validates types/bounds, shallow-merges act_type_enabled and daily_caps onto current row, sets bumpStreakReset when acts_enabled moves false -> true, sets bumpUsageEnteredAt when usage_week_pct is in patch).
2) Add scripts/brain/brain-governor-selftest.mjs exercising every rule and run `node scripts/brain/brain-governor-selftest.mjs`.
3) Add supabase/functions/_shared/brainGovernor.ts: loadGovernorState(sb), countActWritesToday(sb, actType, easternStartIso) (applied + undone for actType + ebay_qty_undo when ebay_qty_lower, plus total if _global cap set), and tripKillSwitchOnStreak(sb, opts) (if consecutive real write failures >= fail_streak_limit while acts_enabled is true: update brain_settings acts_enabled = false, insertDecision status:'approved' actor:'governor' lever:'kill_switch' usage_class:'light' -> transitionDecision 'acted', and upsert one health/action bell row with decision_id linked).

Exit when: `node scripts/brain/brain-governor-selftest.mjs` exits 0; both modules exist; erasable TS only; phase 3 is Done.
Do not: edit brain-safe-act, brain-ebay-pulse, or README.md; require deno; deploy; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 3 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 4 - Heartbeat cron SQL & scheduler

```text
Do KK brain/trust-and-seatbelts phase 4. Parallel A (touch ONLY scripts/supabase/brain-heartbeat-cron.sql and scripts/supabase/schedule-brain-heartbeat-cron.mjs — do NOT edit README.md).

Read: README.md Decisions; PHASES phase 4; scripts/supabase/brain-notifications-cron.sql; scripts/supabase/schedule-brain-notifications-cron.mjs.

Do: Write scripts/supabase/brain-heartbeat-cron.sql for job `brain-pulse-heartbeat-8am-et` (`0 12,13 * * *` UTC with `WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 8` DST guard — 8:00 AM ET, 1h after the 7 AM build; `net.http_post` to `brain-ebay-pulse` with `'x-cron-secret', '__CRON_SECRET__'`, `body := '{"mode":"heartbeat"}'::jsonb`, and `timeout_milliseconds := 60000`; comment classifying job as light). Write scripts/supabase/schedule-brain-heartbeat-cron.mjs modeled on schedule-brain-notifications-cron.mjs (`--print` dry-run redacting secret + `$$` check). Note in a file header comment that gated drills use `node scripts/supabase/invoke-brain-pulse.mjs --mode heartbeat [--dry-run]`. Run `node scripts/supabase/schedule-brain-heartbeat-cron.mjs --print`.

Exit when: both files exist; `--print` exits 0 with secret redacted and `timeout_milliseconds := 60000`; phase 4 is Done.
Do not: schedule on live; print or commit a real secret; touch the 7 AM job or README.md; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 4 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 5 - SQL tests, backup drill & password doc

```text
Do KK brain/trust-and-seatbelts phase 5. Parallel A (touch ONLY scripts/supabase/brain-settings-*.sql, scripts/brain/brain-backup-restore-drill.mjs, RESTORE-DRILL.sql, and DB-PASSWORD-ROTATION.md — do NOT edit README.md).

Read: README.md; PHASES phase 5; supabase/migrations/20261222_brain_settings.sql; scripts/supabase/brain-decisions-selftest.sql; scripts/supabase/brain-exec-sql.mjs; scripts/supabase/dbConnect.mjs.

Do:
1) Write scripts/supabase/brain-settings-selftest.sql (single DO block testing id = 1 check rejects id = 2, fail_streak_limit and usage_week_pct bounds checks, anon/authenticated table + RPC grant denials, non-admin authenticated 0-row SELECT, and brain_check_morning_pulse_health pre-07:30 ET + synthetic timestamp behavior, ending with `RAISE EXCEPTION 'brain_settings_selftest_passed'`), scripts/supabase/brain-settings-check.sql (SELECT-only check of brain_settings, 7 AM + 8 AM cron.job rows, brain_check_morning_pulse_health(), recent failed act streak, and unlinked health bell rows), and scripts/supabase/brain-settings-rollback.sql.
2) Write scripts/brain/brain-backup-restore-drill.mjs (import `connectPgClient` from `../supabase/dbConnect.mjs` relative to `scripts/brain/` which resolves to `scripts/supabase/dbConnect.mjs`; `--dry-spec` flag prints table FK order + backup dir `~/.kk-brain-backups/` and exits 0 with zero DB connection; live run dumps all existing `public.brain_*` base tables outside git with row counts + SHA-256 hashes, then inside `BEGIN ... ROLLBACK` runs `ALTER TABLE ... DISABLE TRIGGER USER`, child-first DELETE, parent-first re-INSERT, `ENABLE TRIGGER USER`, count + SHA-256 verification, unconditional `ROLLBACK` in `finally`, and post-rollback live count verification) + companion docs/plans/brain/09-trust-and-seatbelts/RESTORE-DRILL.sql documenting the exact SQL + script workflow (no secrets).
3) Write docs/plans/brain/09-trust-and-seatbelts/DB-PASSWORD-ROTATION.md (Supabase Dashboard steps, Supavisor pooler `aws-0-us-west-2.pooler.supabase.com:5432`, `.env`/`.env.local` `SUPABASE_DB_PASSWORD`/`PGPASSWORD`/`SUPABASE_DB_URL` URL-encoding note, `npx supabase link`, note that Edge Functions and `pg_cron` use `SUPABASE_SERVICE_ROLE_KEY` so storefront/Brain crons have zero downtime, blanks only, and explicit statement that plan close does not wait on rotation). Run `node scripts/brain/brain-backup-restore-drill.mjs --dry-spec`.

Exit when: all 6 files exist; `--dry-spec` exits 0; `check.sql` has zero writes; zero secrets in any file; phase 5 is Done.
Do not: connect to live DB; rotate password; commit dumps; edit README.md; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 5 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 6 - Wire `brain-safe-act` seatbelts

```text
Do KK brain/trust-and-seatbelts phase 6. SOLO.

Read: README.md; PHASES phase 6; supabase/functions/brain-safe-act/index.ts; supabase/functions/_shared/brainGovernorCore.ts; supabase/functions/_shared/brainGovernor.ts; supabase/functions/_shared/brainLog.ts; supabase/functions/_shared/brainLogCore.ts.

Do: In supabase/functions/brain-safe-act/index.ts (never use `node:*` imports inside supabase/functions/):
1) Delete `DAILY_CAP`. Never fall back to 10.
2) Add admin-only `mode: "settings_update"` (requires signed-in admin user `admin.userId`; runs even when `acts_enabled` is false so the switch can be turned back on; accepts optional `is_test?: boolean` for synthetic drill runs). Read current `brain_settings`, validate & shallow-merge patch via `validateAndMergeSettingsPatch` (`invalid_settings_payload` on bad input). Call `insertDecision(service, { actor: "admin", lever: "settings", usage_class: "light", status: "approved", platform: "all", proposal, rationale, metrics_before, is_test: body?.is_test === true })` BEFORE updating `brain_settings` — if it throws, refuse `decision_log_failed` without mutating settings. Update `brain_settings` (`id = 1`, setting `updated_by`, `updated_at`, `usage_entered_at` if usage changed, `streak_reset_at` if `bumpStreakReset`); if DB update fails, transition decision `approved -> failed` and refuse `settings_write_failed`; otherwise call `transitionDecision(service, id, "acted", summary, { metrics_after })` and return `{ ok: true, mode: "settings_update", settings, decision_id }`.
3) Before `preview`, `confirm`, and `undo`, call `loadGovernorState` + `countActWritesToday` + `checkActGate` and refuse with exact error code (`settings_unavailable`, `kill_switch_off`, `act_type_disabled`, `daily_cap_unconfigured`, `daily_cap_reached`) plus a clear human-readable `reason` string (which `js/shared/adminNav.js` renders directly).
4) After logging real write-failure `brain_act_log` rows in `confirm` or `undo`, call `tripKillSwitchOnStreak` and return `kill_switch_tripped` in the response JSON.
5) Document every new refusal code and the exact `settings_update` payload/response contract in README.md. Re-run `node scripts/brain/brain-governor-selftest.mjs`.

Exit when: zero `DAILY_CAP` references remain; Node selftest exits 0; zero `node:*` imports in `supabase/functions/`; refusal codes + `settings_update` contract are in README.md; phase 6 is Done.
Do not: deploy; call eBay; pass `status:"acted"` to `insertDecision`; edit `brain-ebay-pulse`; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 6 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 7 - Harden auth, wire `heartbeat`, type `health`

```text
Do KK brain/trust-and-seatbelts phase 7. SOLO.

Read: README.md; PHASES phase 7; supabase/functions/_shared/amazonAuthUtils.ts (`requireAdminJson`, `decodeJwtRole`); supabase/functions/brain-ebay-pulse/index.ts; supabase/migrations/20261222_brain_settings.sql; supabase/migrations/20261116_brain_notifications.sql; supabase/functions/_shared/brainLog.ts; supabase/functions/_shared/brainPulseUtils.ts; supabase/functions/_shared/brainLogCore.ts.

Do (never use `node:*` imports inside supabase/functions/):
1) In `supabase/functions/_shared/amazonAuthUtils.ts`, fix `requireAdminJson` so `service_role` ONLY short-circuits when the bearer token matches `Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")` via equal-length constant-time byte comparison (unequal lengths return false, never throw) — never on unverified base64 `decodeJwtRole(authHeader) === "service_role"` alone (which is an auth bypass on `verify_jwt = false` functions).
2) In `supabase/functions/brain-ebay-pulse/index.ts`, also verify `!isCron` requires `admin.ok && (Boolean(admin.userId) || bearer === supabaseServiceKey)`. Add `"heartbeat"` to `Mode` without removing or altering any existing mode (`preview`, `send`, `store`, `score`, `evaluate`, or Plan 08 revive path).
3) Branch `if (mode === "heartbeat")` BEFORE `runAllSensors(service)` so sensor crashes cannot block the 8 AM health check and sensors do not run twice.
4) Call `service.rpc("brain_check_morning_pulse_health")`. On RPC error return HTTP 500 `heartbeat_check_failed`. If `dryRun` is true, `before_window` is true, or `healthy` is true, return `{ ok: true, mode: "heartbeat", dry_run: dryRun, health, written: 0 }` and write nothing.
5) When `healthy === false` after 07:30 ET and `!dryRun`, build `dedupeKey = "${etDate}:health-missed-pulse-7am"`: insert a `proposed` decision via `insertDecision` FIRST (`actor: "heartbeat"`, `lever: "health"`, `usage_class: "light"`, `platform: "all"`, `dedupe_key: dedupeKey`, `issue_key: "health-missed-pulse-7am"`), then upsert one `brain_notifications` row (`dedupe_key: dedupeKey`, `theme: "health"`, `severity: "action"`, `created_for_date: etDate`, that `decision_id`, `title`, `detail`, `payload: { item_id: "health-missed-pulse-7am", propose_only: true, health }`, `onConflict: "dedupe_key"`, `ignoreDuplicates: true`). If either write fails, return HTTP 500 with the `health` payload — do NOT leave a bell row with null `decision_id` (that breaks `brain-decisions-check.sql`).
6) Add `health` to `PulseItem["theme"]` in `_shared/brainPulseUtils.ts` and `THEME_LEVERS.health` in `_shared/brainLogCore.ts` (do NOT edit `js/shared/adminNav.js` — Plan 10 owns `BELL_THEME_PAGES.health`). Run `node scripts/brain/brain-governor-selftest.mjs`.

Exit when: `requireAdminJson` rejects forged unsigned `service_role` tokens; `heartbeat` branches before `runAllSensors`; `health` theme typed + mapped; alert path never leaves a null-`decision_id` bell; existing modes/revive path untouched; checks pass; phase 7 is Done.
Do not: deploy; schedule cron; call eBay; add a new function; edit adminNav.js; fail-open a null-`decision_id` bell; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 7 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 8 - Pre-deploy security audit

```text
Do KK brain/trust-and-seatbelts phase 8. SOLO.

Read: README.md; PHASES phase 8; all `supabase/migrations/*brain*.sql` (including `20261222_brain_settings.sql`); `supabase/config.toml`; `supabase/functions/_shared/amazonAuthUtils.ts`; `supabase/functions/brain-ebay-pulse/index.ts`; `supabase/functions/brain-safe-act/index.ts`; `supabase/functions/_shared/brain*.ts`; `supabase/functions/send-push-notification/index.ts` (auth check only — never copy keys).

Do: Write `docs/plans/brain/09-trust-and-seatbelts/SECURITY-AUDIT.md`:
1) Matrix of every `brain_*` table, `v_brain_*` view (`security_invoker = true`), and `brain_*` SQL function (`SECURITY DEFINER`, `search_path = public`, `EXECUTE` grants, `anon`/`PUBLIC` revocation, `authenticated` grants).
2) Matrix of Brain Edge Functions (`brain-ebay-pulse`, `brain-safe-act` across `preview`/`confirm`/`undo`/`settings_update`), `_shared/amazonAuthUtils.ts` (`service_role` signature fix), any remaining non-Brain functions copying `decodeJwtRole` (`ebay-manage-listing`, `ebay-manage-ads`, `ebay-refresh-token`, `analytics-aggregate`, `amazon-auth-status` — check their `config.toml` `verify_jwt` status), and `send-push-notification` (no `config.toml` block and no in-code caller check — Plan 11 owns adding auth while keeping `stripe-webhook` working).
3) Credential/secret sweep across `supabase/functions/` and `scripts/` checking for hardcoded JWTs, service-role keys, cron secrets, or DB passwords (referencing why the leaked `run-migration` function was deleted). Name file paths only — NEVER paste secret values.

Exit when: `SECURITY-AUDIT.md` is complete and contains zero secret values; phase 8 is Done.
Do not: paste secrets; deploy; alter live grants; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 8 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 9 - Apply schema, SQL self-test & RLS (GATED — Auto-run-gated: on)

```text
Do KK brain/trust-and-seatbelts phase 9. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/09-trust-and-seatbelts/PHASES.md phase 9; supabase/migrations/20261222_brain_settings.sql; scripts/supabase/brain-settings-selftest.sql.

Do:
1. Verify PHASES row 8 is Done.
2. Apply the migration via:
   `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261222_brain_settings.sql`
   (NEVER run `supabase db push`.)
3. Run the rolled-back SQL self-test:
   `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-settings-selftest.sql --expect-error brain_settings_selftest_passed`
   Require `PASS: ... brain_settings_selftest_passed`.
4. Run RLS audit:
   `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_settings`
   Require `RLS_AUDIT_PASSED`.
5. Verify RPC grants:
   `node scripts/supabase/brain-exec-sql.mjs --query "SELECT has_function_privilege('anon','public.brain_check_morning_pulse_health(timestamptz)','EXECUTE') AS anon_exec, has_function_privilege('authenticated','public.brain_check_morning_pulse_health(timestamptz)','EXECUTE') AS auth_exec, has_function_privilege('service_role','public.brain_check_morning_pulse_health(timestamptz)','EXECUTE') AS service_exec"`
   Require anon/authenticated false and service_role true.
6. Run Supabase security advisor if available (0 new findings on `brain_settings` / `brain_check_morning_pulse_health`) and record all outputs in `docs/plans/brain/09-trust-and-seatbelts/EVIDENCE.md`.

Exit when: schema live, self-test rolled back with `brain_settings_selftest_passed`, `RLS_AUDIT_PASSED`, RPC grants verified, Phase 9 section in EVIDENCE.md.
Do not: run `supabase db push`; deploy functions yet; schedule cron yet; call eBay; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 9 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 10 - Deploy functions & 401 checks (GATED — Auto-run-gated: on)

```text
Do KK brain/trust-and-seatbelts phase 10. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/09-trust-and-seatbelts/PHASES.md phase 10; docs/plans/brain/09-trust-and-seatbelts/EVIDENCE.md; supabase/config.toml.

Do:
1. Verify PHASES row 9 is Done.
2. Confirm `supabase/config.toml` `[functions.*]` count is unchanged (no new Edge Function).
3. Archive pre-deploy copies of `brain-safe-act` and `brain-ebay-pulse` outside git (`~/.kk-brain-backups/pre-plan09-edge/` via local archive — NEVER run `supabase functions download` inside the repo root). Record `git rev-parse HEAD` and `supabase functions list --project-ref yxdzvzscufkvewecvagq` versions in EVIDENCE.md.
4. Deploy both:
   `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
   `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
5. Probe BOTH unauthenticated POST and a forged unsigned `{"role":"service_role"}` Bearer token against `brain-safe-act` (`preview`, `settings_update`) and `brain-ebay-pulse` (`heartbeat`), and record all `401` responses in EVIDENCE.md. Prefer `invoke-brain-pulse.mjs --unauth-check` plus an equivalent forged-JWT probe for heartbeat/settings_update.

Exit when: pre-deploy backup saved outside git; both functions deployed; unauthenticated and forged-service_role probes all return 401; recorded in EVIDENCE.md.
Do not: run marketplace writes; run `functions download` in repo; schedule the 8 AM cron before Phase 11 passes; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 10 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 11 - Backup/restore, kill-switch & heartbeat drills (GATED — Auto-run-gated: on)

```text
Do KK brain/trust-and-seatbelts phase 11. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/09-trust-and-seatbelts/PHASES.md phase 11; docs/plans/brain/09-trust-and-seatbelts/EVIDENCE.md; scripts/supabase/brain-settings-check.sql; scripts/supabase/brain-decisions-check.sql.

Do (with zero eBay calls):
1. Run `node scripts/brain/brain-backup-restore-drill.mjs` — dump live `public.brain_*` tables outside git (`~/.kk-brain-backups/`), run transactional child-first delete + parent-first restore + SHA-256/count check + `ROLLBACK`, verify live post-drill counts are unchanged, and confirm `git status` has no dump file.
2. Mint a short-lived signed-in admin JWT via `auth.admin.generateLink` + `verifyOtp` (sign out in `finally`), call `settings_update` (`{ mode: "settings_update", acts_enabled: false, is_test: true }`), prove `brain-safe-act` `preview` refuses with `kill_switch_off` (0 eBay calls), then restore the exact seed (`{ mode: "settings_update", acts_enabled: true, is_test: true }`) and verify `acts_enabled = true` and `streak_reset_at` bumped.
3. Invoke `node scripts/supabase/invoke-brain-pulse.mjs --mode heartbeat --dry-run` and record the HTTP 200 health JSON (`0` bell writes).
4. Run `brain-decisions-check.sql` and `brain-settings-check.sql` (`--split`) and confirm `0` drift across all checks. Record all results in `EVIDENCE.md`.

Exit when: EVIDENCE.md has restore counts, kill-switch refusal + restored seed proof, heartbeat dry-run JSON, and 0 drift; zero eBay calls.
Do not: touch eBay listings; leave `acts_enabled` off; commit dumps; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 11 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 12 - Schedule 8 AM ET heartbeat cron (GATED — Auto-run-gated: on)

```text
Do KK brain/trust-and-seatbelts phase 12. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/09-trust-and-seatbelts/PHASES.md phase 12; docs/plans/brain/09-trust-and-seatbelts/EVIDENCE.md; scripts/supabase/schedule-brain-heartbeat-cron.mjs.

Do:
1. Verify PHASES row 11 is Done.
2. Run `node scripts/supabase/schedule-brain-heartbeat-cron.mjs --print` and confirm `CRON_SECRET` is redacted and `timeout_milliseconds := 60000` is present.
3. Apply `node scripts/supabase/schedule-brain-heartbeat-cron.mjs` (only after Phase 11 passed).
4. Query cron.job via:
   `node scripts/supabase/brain-exec-sql.mjs --query "SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname IN ('brain-pulse-heartbeat-8am-et','brain-notifications-build-7am-et') ORDER BY jobname"`
   Confirm `brain-pulse-heartbeat-8am-et` is active (`0 12,13 * * *`, ET hour = 8) and `brain-notifications-build-7am-et` is untouched and active. Record in README.md and EVIDENCE.md. Never print CRON_SECRET.

Exit when: heartbeat cron active; 7 AM job intact; recorded; no secret printed.
Do not: schedule before Phase 11 passes; print CRON_SECRET; alter the 7 AM job.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 12 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 13 - Ops runbook

```text
Do KK brain/trust-and-seatbelts phase 13. SOLO.

Read: README.md, EVIDENCE.md, SECURITY-AUDIT.md, RESTORE-DRILL.sql, DB-PASSWORD-ROTATION.md, scripts/supabase/brain-settings-check.sql.

Do: Write `docs/plans/brain/09-trust-and-seatbelts/RUNBOOK.md` covering: how to inspect `brain_settings`, how to flip `acts_enabled` / per-act flags / `daily_caps` / `usage_week_pct` via `settings_update`, how `fail_streak_limit` and `streak_reset_at` work and how to recover from an anomaly trip, what `health` bell alerts mean (`health-missed-pulse-7am` and `kill_switch`; note Plan 10 owns `BELL_THEME_PAGES.health` deep-link), how to check the 7 AM and 8 AM `pg_cron` jobs and run `brain-settings-check.sql` + `brain-backup-restore-drill.mjs`, and links to `SECURITY-AUDIT.md`, `RESTORE-DRILL.sql`, `DB-PASSWORD-ROTATION.md`, and `EVIDENCE.md`.

Exit when: `RUNBOOK.md` exists and links all four files; phase 13 is Done.
Do not: deploy; change live settings; print secrets; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 13 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 14 - Indexes + plan close

```text
Do KK brain/trust-and-seatbelts phase 14. SOLO.

Read: README.md + PHASES.md + EVIDENCE.md + RUNBOOK.md + SECURITY-AUDIT.md + RESTORE-DRILL.sql + DB-PASSWORD-ROTATION.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1–13 are Done (including gated phases 9–12), all companion docs exist, and EVIDENCE.md shows the seed restored (`acts_enabled = true`, `ebay_qty_lower = true`, cap `10`) and zero drift. Set Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` on this README.md, and set Status `Done (YYYY-MM-DD)` on docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md.

Exit when: all four Status values are `Done (date)`, Auto-chain is off, and phase 14 is Done.
Do not: mark Done with an open gated phase or kill switch off; start another plan's code; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/09-trust-and-seatbelts -Phase 14 -Status Done -Chain` from the repo root (next.ps1 should report `[brain/trust-and-seatbelts] all phases Done.`) and summarize the completed plan for Justin. Then stop.
```
