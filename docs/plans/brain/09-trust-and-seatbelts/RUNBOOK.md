# KK Brain trust and seatbelts - ops runbook

How to run the Brain seatbelts day to day. Plan: [README.md](README.md). Live proofs: [EVIDENCE.md](EVIDENCE.md). No secrets, tokens, or passwords belong in this file or in any command output you paste.

Companion artifacts:

- [SECURITY-AUDIT.md](SECURITY-AUDIT.md) - pre-deploy audit of every `brain_*` table/view/RPC, auth checks, `decodeJwtRole` inventory, `send-push-notification` hand-off to Plan 11.
- [RESTORE-DRILL.sql](RESTORE-DRILL.sql) - the transactional restore shape (`BEGIN` ... `ROLLBACK`) the drill script runs.
- [DB-PASSWORD-ROTATION.md](DB-PASSWORD-ROTATION.md) - checklist for rotating the Postgres password (not done in this plan).
- [EVIDENCE.md](EVIDENCE.md) - phase 9-12 live results (apply, RLS, deploy, 401 probes, drills, cron).

Local tooling rules (Justin's PC, repo root): SQL goes through `node scripts/supabase/brain-exec-sql.mjs` (never `supabase db push`); pulse is invoked with `node scripts/supabase/invoke-brain-pulse.mjs`; deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`; never run `supabase functions download` in the repo root; never print `.env` or `bots.json`.

## 1. Inspect `brain_settings`

Singleton row `public.brain_settings` (`id = 1`). Columns: `acts_enabled`, `act_type_enabled` (jsonb), `daily_caps` (jsonb), `fail_streak_limit` (1..20), `streak_reset_at`, `usage_week_pct` (0..100 or null), `usage_entered_at`, `updated_at`, `updated_by`.

Seed (what "normal" looks like): `acts_enabled = true`, `act_type_enabled = {"ebay_qty_lower": true}`, `daily_caps = {"ebay_qty_lower": 10}`, `fail_streak_limit = 3`, `usage_week_pct = null`.

Read it (SELECT-only):

```powershell
node scripts/supabase/brain-exec-sql.mjs --query "SELECT * FROM public.brain_settings"
```

Or run the full drift check (section 6). Admins can also `SELECT` the row from the browser (RLS: admin `SELECT` only; `anon` / non-admin get nothing; nobody but `service_role` can write directly).

Fail-closed: if the row is missing, unreadable, or malformed, `brain-safe-act` refuses every `preview` / `confirm` / `undo` with `settings_unavailable`. Nothing ever falls back to a cap of 10.

## 2. Change settings via `settings_update`

Never `UPDATE brain_settings` by hand on live - every change must go through `brain-safe-act` `mode: "settings_update"` so it is audited in `brain_decisions` (`actor: admin`, `lever: settings`, `approved -> acted`, or `-> failed` on a DB error). Full contract and refusal codes: README "Phase 6" section.

- Caller must be a signed-in admin (admin JWT). The service key alone gets `admin_user_required` (403). Unauthenticated or forged tokens get `401`.
- Works while the kill switch is off.
- Plan 10's Brain page Usage tab will be the normal UI. Until then use the admin session in Edge, or the drill helper pattern in `scripts/brain/brain-killswitch-drill.mjs` (mints a short-lived admin session, never prints tokens, signs out in `finally`).

Body (all fields optional, at least one settings field required; unknown keys rejected):

```json
{ "mode": "settings_update", "acts_enabled": false, "note": "why", "is_test": false }
```

| Goal | Patch |
|---|---|
| Kill switch OFF (stop all acts) | `{"acts_enabled": false}` |
| Kill switch back ON | `{"acts_enabled": true}` (also bumps `streak_reset_at = now()`) |
| Disable one act type | `{"act_type_enabled": {"ebay_qty_lower": false}}` (shallow merge; other keys kept) |
| Change a daily cap | `{"daily_caps": {"ebay_qty_lower": 5}}`; remove with `null` (that type then refuses `daily_cap_unconfigured`) |
| Add a global cap | `{"daily_caps": {"_global": 20}}` |
| Streak limit | `{"fail_streak_limit": 3}` (1..20) |
| Weekly usage | `{"usage_week_pct": 45}` (sets `usage_entered_at = now()`); `null` clears it |
| Drill / test change | add `"is_test": true` so the decision stays out of admin views |

Caps count `applied` + `undone` rows in `brain_act_log` since midnight America/New_York, per family (`ebay_qty_lower` + `ebay_qty_undo`), plus `_global` if set.

Usage governor: enter `usage_week_pct` weekly from the Super plan usage page. When it is `null`, unreadable, or `>= 70`, heavy work is paused (`heavyAllowed = false`) and light ops keep running. `usageStale` is flagged when the number is missing or older than 7 days. A `null` value means heavy stays paused - enter a number to unpause.

Refusal codes you may see: `settings_unavailable`, `kill_switch_off`, `act_type_disabled`, `daily_cap_unconfigured`, `daily_cap_reached` (acts); `invalid_settings_payload` (400), `decision_log_failed` (500, settings untouched), `settings_write_failed` (500, decision moved to `failed`).

## 3. Anomaly stop: `fail_streak_limit` and `streak_reset_at`

- After a real write failure in `confirm` or `undo`, `brain-safe-act` counts consecutive real write failures in `brain_act_log` since `streak_reset_at`.
- Not counted: `previewed` rows, and `failed` rows whose `error` starts with `no_op:`, `dry_run:`, or `live_patch_disabled:`. Any `applied` or `undone` row resets the streak.
- At `>= fail_streak_limit` (default 3) the governor sets `acts_enabled = false`, logs a `kill_switch` decision (`actor: governor`, `approved -> acted`), and upserts one linked `health` / `action` bell (dedupe `<etDate>:kill-switch-trip:<timestamp>`). The response carries `kill_switch_tripped: true`.

Recover after a trip:

1. Do not just flip it back on. Read the failing rows: `node scripts/supabase/brain-exec-sql.mjs --query "SELECT created_at, act_type, status, error FROM public.brain_act_log ORDER BY created_at DESC LIMIT 20"`.
2. Find the cause (eBay token expired, listing ended, API outage, code bug). Fix it or wait it out. Check DO-NOT-LIST before any retry.
3. Re-enable with `settings_update {"acts_enabled": true, "note": "<cause + fix>"}`. This bumps `streak_reset_at`, so old failures stop counting.
4. Dismiss the `health` bell once the next act succeeds. If it trips again, leave it off and escalate.

## 4. `health` bell alerts

Theme `health`, severity `action`, always linked to a `decision_id` (`brain-decisions-check.sql` checks 2-3 must stay 0).

| Alert | Source | Meaning | What to do |
|---|---|---|---|
| `health-missed-pulse-7am` (dedupe `<etDate>:health-missed-pulse-7am`) | 8 AM ET heartbeat (`brain-ebay-pulse` `mode: "heartbeat"`) | The 7 AM ET `store` build did not run, did not return HTTP 200 `ok:true, mode:store, dry_run:false` for today, or the job is inactive. Linked `proposed` decision (`actor: heartbeat`, `lever: health`). | Check the 7 AM job (section 5) and pulse logs; rerun the build with `node scripts/supabase/invoke-brain-pulse.mjs --mode store` only if the job truly missed. |
| `kill_switch` (dedupe `<etDate>:kill-switch-trip:...`) | `brain-safe-act` governor | Acts were auto-stopped after repeated write failures. | Follow section 3. |

Deep link: Plan 10 owns `BELL_THEME_PAGES.health` in `js/shared/adminNav.js`. Until Plan 10 ships, `health` bells open the admin index.

Known false negative (see EVIDENCE Phase 9 note): `pg_net` keeps `net._http_response` for about 6 h, so ad-hoc or late-day heartbeat calls can report `healthy: false` (`http_body_not_store_ok`) even when the 7 AM build worked. The scheduled 8 AM run is inside retention. Treat late-day dry-run "unhealthy" with that reason as noise and confirm against `brain_notifications` for today.

## 5. Check the 7 AM and 8 AM `pg_cron` jobs

| Job | Schedule (UTC) | ET guard | Does |
|---|---|---|---|
| `brain-notifications-build-7am-et` | `0 11,12 * * *` | hour = 7 | `brain-ebay-pulse` `mode: store` (builds today's bells) |
| `brain-pulse-heartbeat-8am-et` | `0 12,13 * * *` | hour = 8 | `brain-ebay-pulse` `mode: heartbeat` (light; checks the 7 AM build) |

Both use a DST guard, so one of the two UTC runs each day logs `succeeded` with `0 rows` - that is normal.

```powershell
node scripts/supabase/brain-exec-sql.mjs --query "SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname LIKE 'brain-%'"
node scripts/supabase/brain-exec-sql.mjs --query "SELECT j.jobname, d.status, d.return_message, d.start_time FROM cron.job_run_details d JOIN cron.job j USING (jobid) WHERE j.jobname LIKE 'brain-%' ORDER BY d.start_time DESC LIMIT 10"
```

Never select `cron.job.command` in output you share - it contains the cron secret. Health RPC (service_role only): `SELECT public.brain_check_morning_pulse_health(now())`. Heartbeat dry run (read-only, 0 bell writes): `node scripts/supabase/invoke-brain-pulse.mjs --mode heartbeat --dry-run`. Re-schedule the heartbeat only with `node scripts/supabase/schedule-brain-heartbeat-cron.mjs --print` first (secret redacted), then without `--print`; never alter the 7 AM job.

## 6. Drift check and backup/restore drill

Drift / health check (SELECT-only):

```powershell
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-settings-check.sql --split
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-decisions-check.sql --split
```

Healthy: `check_1` one row with seed values; `check_2` both jobs active; `check_3` ok; `real_fail_streak` below the limit; `unlinked_health_bells = 0`; `bad_grants = 0`; decisions checks 2-8 empty. `heavy_paused: true` while `usage_week_pct` is null is expected.

Backup + restore drill (run monthly and before any risky migration):

```powershell
node scripts/brain/brain-backup-restore-drill.mjs --dry-spec   # offline, zero DB calls
node scripts/brain/brain-backup-restore-drill.mjs              # live dump + rolled-back restore
```

The live run dumps every `public.brain_*` table to `~/.kk-brain-backups/<timestamp>/` (outside git) with SHA-256 hashes, then restores inside one transaction (`DISABLE TRIGGER USER`, child-first delete, parent-first insert, verify counts/hashes) and always `ROLLBACK`s. Expect `rolled_back: true`, `post_rollback_ok: true`, `restore_verified: true`, and `git status` showing no dump files. Shape: [RESTORE-DRILL.sql](RESTORE-DRILL.sql). Never commit a dump. A real restore (not a drill) is an owner decision.

Rollback of the whole seatbelt schema (emergency only, owner decision): `scripts/supabase/brain-settings-rollback.sql`. Removing `brain_settings` makes every act refuse `settings_unavailable` (fail closed).

## 7. Security and credentials

- Audit results and open hand-offs: [SECURITY-AUDIT.md](SECURITY-AUDIT.md). Re-run the dashboard Security Advisor after any new `brain_*` migration.
- `requireAdminJson` only accepts `service_role` on an exact constant-time match with the real service key; forged unsigned JWTs return `401` (EVIDENCE Phase 10). Recheck with `node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` (add `--fn brain-safe-act`).
- DB password rotation: [DB-PASSWORD-ROTATION.md](DB-PASSWORD-ROTATION.md).
