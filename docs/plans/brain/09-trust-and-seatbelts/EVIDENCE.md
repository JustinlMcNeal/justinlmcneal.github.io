# KK Brain trust and seatbelts — evidence

Live verification log for gated phases 9–12 (plan [`README.md`](README.md)). No secrets, tokens, or passwords are recorded here.

## Phase 9 — Apply schema, SQL self-test & RLS (2026-12-07, ~8:20 PM ET)

Pre-check: `PHASES.md` row 8 = `Done (2026-12-07)`. Pre-apply: `to_regclass('public.brain_settings')` and `to_regprocedure('public.brain_check_morning_pulse_health(timestamptz)')` were both `null`.

| Step | Command | Result |
|---|---|---|
| Apply migration | `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261222_brain_settings.sql` | `APPLIED: supabase/migrations/20261222_brain_settings.sql (rows=0)` (no `supabase db push`) |
| SQL self-test (rolled back) | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-settings-selftest.sql --expect-error brain_settings_selftest_passed` | `PASS: scripts/supabase/brain-settings-selftest.sql rolled back with expected message: brain_settings_selftest_passed` |
| RLS audit | `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_settings` | RLS enabled; policies `brain_settings_admin_select(SELECT)`, `brain_settings_service_role_all(ALL)`; anon/PUBLIC denied, authenticated SELECT-only; non-admin authenticated SELECT → 0 rows; REST anon probe → HTTP 401. **`RLS_AUDIT_PASSED`** |
| RPC grants | `has_function_privilege(... 'public.brain_check_morning_pulse_health(timestamptz)', 'EXECUTE')` | `anon_exec = false`, `auth_exec = false`, `service_exec = true` |
| RPC config | `pg_proc` | `prosecdef = true`, `proconfig = {search_path=public}` |
| Seed | `SELECT ... FROM public.brain_settings` | `id = 1`, `acts_enabled = true`, `act_type_enabled = {"ebay_qty_lower": true}`, `daily_caps = {"ebay_qty_lower": 10}`, `fail_streak_limit = 3`, `usage_week_pct = null` |
| Security advisor | Supabase MCP not signed in and CLI v2.72.4 has no advisors command, so the advisor's security lints were run as SQL against live (`rls_disabled_in_public`, `rls_enabled_no_policy`, `function_search_path_mutable`, `security_definer_view` (non-`security_invoker`), SECURITY DEFINER RPC executable by anon/authenticated, anon table privileges, authenticated write privileges on `brain_settings`) across all `public.brain_*` / `v_brain_*` objects | `[]` — **0 findings** (0 new on `brain_settings` / `brain_check_morning_pulse_health`). Re-run the dashboard Security Advisor when convenient to confirm. |

Not done in this phase (per Do-not): no function deploys, no cron scheduling, no eBay calls.

### Observation for phases 11–12 (no change made)

Live read-only call `SELECT public.brain_check_morning_pulse_health(now())` at ~8:20 PM ET returned `healthy: false`, `reason: http_body_not_store_ok`, even though today's 7 AM job ran (`run_status = succeeded`, `run_message = 1 row`) and `brain_notifications` has 15 rows for 2026-12-07. Cause: `pg_net` keeps `net._http_response` for only ~6 h (oldest row at check time 2026-12-07 2:25 PM ET), and other crons keep writing responses. So `http_checked` stays true after about 1 PM ET while the 7 AM store response has already been purged, and the `brain_notifications` fallback never runs. The scheduled 8 AM ET heartbeat (Phase 12) falls inside retention, so it should work. Ad-hoc or late-day heartbeat calls will report false unhealthy. Suggested follow-up (owner/plan decision, not done here): use the notification fallback whenever no matching **store-shaped** response is found, or limit the HTTP check to responses created inside the 07:00–08:00 ET window.


## Phase 10 — Deploy functions & 401 checks (2026-12-07, ~8:23 PM ET)

Pre-check: `PHASES.md` row 9 = `Done (2026-12-07)`. `git rev-parse HEAD` = `d220631251597c1016d4458ef0cacaae3647fbcf` (deployed from working tree: phase 7 edits to `brain-ebay-pulse/index.ts`, `_shared/amazonAuthUtils.ts`, `brainLogCore.ts`, `brainPulseUtils.ts` uncommitted; nothing pushed to `main`).

| Step | Command | Result |
|---|---|---|
| Function count | `[functions.*]` blocks in `supabase/config.toml` | `17`, `config.toml` unchanged vs HEAD (no new Edge Function) |
| Static checks | `DAILY_CAP` in `brain-safe-act`; `node:*` imports in `supabase/functions/`; `node scripts/brain/brain-governor-selftest.mjs` | `0`; `0`; `97 passed, 0 failed` |
| Pre-deploy backup (outside git) | `supabase functions download <fn> --use-api` run in `~/.kk-brain-backups/pre-plan09-edge/20261207-202238/deployed/` (never in repo root) + `git archive HEAD` of both functions + `_shared` to `.../git-head/functions-HEAD.zip` | 30 files saved; `git status` shows no backup files |
| Versions before | `supabase functions list` | `brain-safe-act` v3 (2026-12-07 18:09 UTC), `brain-ebay-pulse` v8 (2026-12-08 00:35 UTC) |
| Deploy | `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` and same for `brain-ebay-pulse` | both exit 0 |
| Versions after | `supabase functions list` | `brain-safe-act` **v4** (2026-12-08 01:22:50 UTC), `brain-ebay-pulse` **v9** (2026-12-08 01:22:51 UTC) |

### 401 probes (no Authorization vs forged unsigned `alg:none` `{"role":"service_role"}` Bearer)

| Function | Mode | Auth | HTTP | Body |
|---|---|---|---|---|
| brain-safe-act | preview | none | 401 | `{"ok":false,"error":"unauthorized","reason":"Sign in as admin first."}` |
| brain-safe-act | preview | forged service_role | 401 | same |
| brain-safe-act | settings_update | none | 401 | same |
| brain-safe-act | settings_update | forged service_role | 401 | same |
| brain-ebay-pulse | heartbeat (dry_run) | none | 401 | `{"ok":false,"error":"unauthorized"}` |
| brain-ebay-pulse | heartbeat (dry_run) | forged service_role | 401 | same |

`node scripts/supabase/invoke-brain-pulse.mjs --unauth-check` → `PASS: unauthenticated POST brain-ebay-pulse -> 401`; with `--fn brain-safe-act` → `PASS ... brain-safe-act -> 401`.

Not done in this phase (per Do-not): no marketplace writes, no cron scheduling, no settings changes (all probes refused before any work), no secrets printed.


## Phase 11 — Backup/restore, kill-switch & heartbeat drills (2026-12-07, ~8:25 PM ET)

Zero eBay calls: no `confirm`/`undo`, `brain_act_log` stays at 18 rows (0 new rows in the drill window).

### 1. Backup + transactional restore drill
`node scripts/brain/brain-backup-restore-drill.mjs` exited 0. The dump is in `~/.kk-brain-backups/2026-12-08T01-23-49-221Z/`, outside git. The restore ran inside a transaction and was always rolled back. `rolled_back: true`, `post_rollback_ok: true`, `restore_verified: true`.

| Table | Dumped | Restored | SHA-256 |
|---|---|---|---|
| brain_act_log | 18 | 18 | match |
| brain_decisions | 56 | 56 | match |
| brain_decision_events | 104 | 104 | match |
| brain_metric_snapshots | 3 | 3 | match |
| brain_experiments | 15 | 15 | match |
| brain_notifications | 54 | 54 | match |
| brain_settings | 1 | 1 | match |
| brain_sku_score_history | 58 | 58 | match |
| brain_sku_scores | 336 | 336 | match |

`git status` shows no dump files.

### 2. Kill-switch drill
New helper: `node scripts/brain/brain-killswitch-drill.mjs`. It mints a short-lived admin JWT with generateLink + verifyOtp, signs out in `finally`, and always restores the seed in `finally`. It never prints tokens or emails. Exit 0.

| Step | Result |
|---|---|
| `settings_update {acts_enabled:false, is_test:true}` | HTTP 200 `ok:true`, decision `2eab1883-…`. Live `acts_enabled = false` |
| `preview` (bell `d7ef3887-…`, stock_sync) | HTTP 200, `can_confirm:false`, `refusal.error = "kill_switch_off"` ("The Brain kill switch is off (acts_enabled = false).") |
| `settings_update {acts_enabled:true, is_test:true}` | HTTP 200 `ok:true`, decision `a14127f6-…` |
| Final seed | `acts_enabled = true`, `{"ebay_qty_lower": true}`, caps `{"ebay_qty_lower": 10}`, streak 3, `usage_week_pct = null`. No fallback SQL needed |
| `streak_reset_at` | bumped from `2026-12-08T01:25:05Z` to `2026-12-08T01:25:22Z` |

Note: the first run's assertion read top-level `error`. `preview` actually reports a refusal as `ok:true` + `refusal`, so that run checked the wrong field. The kill switch still refused and the seed was restored. That run left 2 extra `is_test` settings decisions (`9ecb7447-…`, `1d4b020a-…`). After fixing the field, the second run passed and is the run reported above.

### 3. Heartbeat dry-run
`node scripts/supabase/invoke-brain-pulse.mjs --mode heartbeat --dry-run`: `http_status: 200`, `ok:true`, `mode:"heartbeat"`, `dry_run:true`, `written: 0`. `health`: `job_found/job_active: true`, `run_status: succeeded`, `run_message: "1 row"`, `http_status: 200`, `healthy: false` (`http_body_not_store_ok`). This is the known late-day `net._http_response` ~6 h retention false negative from the Phase 9 observation. Health bells after the run: 0.

### 4. Drift checks
- `brain-exec-sql.mjs --file scripts/supabase/brain-decisions-check.sql --split`: checks 2–8 all `[]`, so 0 drift. Check 1 counts include 4 `is_test` acted settings decisions from this drill.
- `brain-exec-sql.mjs --file scripts/supabase/brain-settings-check.sql --split`: 1 settings row with the seed restored. 7 AM job active (`0 11,12 * * *`). `real_fail_streak 0`, `unlinked_health_bells 0`, `bad_grants 0`, so 0 drift. `heavy_paused: true` because `usage_week_pct` is null, which is the expected fail-closed behavior.

Not done in this phase (per Do-not): no eBay qty changes, no cron scheduling, no commits, no secrets printed.


## Phase 12 - 8 AM ET heartbeat cron (2026-12-07, Smojo, Auto-run-gated)

- Row 11 confirmed Done before scheduling.
- `node scripts/supabase/schedule-brain-heartbeat-cron.mjs --print`: exit 0, secret shown as `<CRON_SECRET redacted>`, `timeout_milliseconds := 60000` present, body `{"mode":"heartbeat"}`.
- Before apply: only `brain-notifications-build-7am-et` (jobid 109, `0 11,12 * * *`, active, command md5 `1c17682e...`).
- `node scripts/supabase/schedule-brain-heartbeat-cron.mjs`: exit 0, created jobid 112.
- After apply (`brain-exec-sql.mjs --query` on `cron.job`):

| jobid | jobname | schedule | active | note |
|---|---|---|---|---|
| 109 | brain-notifications-build-7am-et | 0 11,12 * * * | true | command md5 unchanged (`1c17682e...`), untouched |
| 112 | brain-pulse-heartbeat-8am-et | 0 12,13 * * * | true | ET hour = 8 guard: true; timeout 60000: true; heartbeat body: true |

- No secret printed (apply output filtered; checks used LIKE booleans, never the command text). Zero eBay calls, no commits.
