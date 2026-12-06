# KK Brain trust and seatbelts — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 8, 9, 10, 11 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, schedule, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | - | solo | Confirm plans 04 and 05 are Done and `_shared/brainLog.ts` exists. Read `brain-safe-act` (`DAILY_CAP`), `20261117_brain_act_log.sql`, `brain-ebay-pulse` cron auth, and `scripts/supabase/brain-notifications-cron.sql`. Record in this README: cap rule, 7 AM job name, whether `brain_settings` already exists, and that no new function will be added. Mark indexes Active | README has Phase 1 findings; indexes Active; phase 1 Done | Promote if 05 is not Done; change code; call eBay; print secrets |
| 2 | Settings migration file | Not started | 1 | D | Add one migration, next free prefix, creating `public.brain_settings` as a singleton (`id` check = 1): `acts_enabled`, `act_type_enabled` jsonb, `daily_caps` jsonb, `fail_streak_limit` int default 3, `usage_week_pct` numeric null, `usage_entered_at`, `updated_at`, `updated_by`. Seed `acts_enabled` true, `ebay_qty_lower` true, cap 10. RLS copied from `20261117_brain_act_log.sql` (admin SELECT only) | File exists; RLS, revoke anon/public, and the seed match the README; phase 2 Done | Apply it; grant authenticated UPDATE; touch other tables |
| 3 | Governor helper | Not started | 2 | F | Add `_shared/brainGovernor.ts`: read the singleton; missing row or query error means acts refused and heavy refused; `usage_week_pct` null or >= 70 pauses heavy only. Export cap and per-act-type lookups. No network except Supabase | File exists; `deno check` passes for the helper; phase 3 Done | Deploy; edit `brain-safe-act`; call a marketplace |
| 4 | Safe-act seatbelts | Not started | 3 | solo | In `brain-safe-act` only: delete `DAILY_CAP`; read caps and flags through the governor; refuse when settings are unreadable, `acts_enabled` is false, or the act type is disabled. After a logged `failed` write, flip `acts_enabled` off at the streak limit, log a decision via `brainLog.ts`, and insert a `health` bell row. Add admin-only `settings_update` (kill switch, flags, caps, usage number) that refuses if the decision log write fails | `DAILY_CAP` is gone; type check passes; refusal reasons named in the README; phase 4 Done | Deploy; call eBay; fall back to a hard-coded 10; edit `brain-ebay-pulse` |
| 5 | Heartbeat mode and cron file | Not started | 1 | F | Add `mode:"heartbeat"` on `brain-ebay-pulse` (admin JWT or `x-cron-secret`). If `cron.job_run_details` shows no succeeded run of `brain-notifications-build-7am-et` for today by 7:30 AM America/New_York, insert one `brain_notifications` row theme `health`, severity `action`, stable dedupe key. Write `scripts/supabase/brain-heartbeat-cron.sql` for 8:00 AM ET (DST pair, same shape as the 7 AM script) with a placeholder secret, not the real one. Classify the job light in a comment | Mode and SQL file exist; type check passes; secret is not in the file; phase 5 Done | Schedule the cron; deploy; call eBay; add a new function |
| 6 | Security audit | Not started | 1 | X | Write `SECURITY-AUDIT.md` in this folder. Cover every `brain_*` table and the brain functions: RLS, grants, `verify_jwt`, in-code auth. Sweep for hardcoded credentials the way the leaked `run-migration` function was a problem. Record that `send-push-notification` has no in-code auth and no `config.toml` block (plan 11 fixes the auth). No secret values in the doc | Audit file exists and names each brain table and function; phase 6 Done | Print secret values; deploy; change grants on live |
| 7 | Restore script and password checklist | Not started | 1 | X | Write `RESTORE-DRILL.sql` (dump/restore steps for brain tables, rollback, no secrets) and `DB-PASSWORD-ROTATION.md` (Supabase dashboard checklist, no password). State that close does not wait on the rotation | Both files exist; neither contains a password or key; phase 7 Done | Rotate the password; restore over production; commit a dump |
| 8 | Apply and deploy | Not started | 2, 4, 5 | solo | Auto, owner go: confirm no new function is being added, apply the settings migration, deploy `brain-safe-act` and `brain-ebay-pulse`. Record RLS and an unauthenticated 401 in the README | Table live with admin-only select; both functions deployed; phase 8 Done | Run a marketplace act; schedule the heartbeat yet |
| 9 | Schedule heartbeat cron | Not started | 5, 8 | solo | Auto, owner go: schedule the 8:00 AM ET heartbeat from the SQL file using the existing cron-secret mechanism. Confirm the job row exists. Do not print the secret | `cron.job` has the heartbeat job and it is active; README notes the job name; phase 9 Done | Print the secret; change the 7 AM job |
| 10 | Restore drill | Not started | 7, 8 | solo | Auto, owner go: dump brain tables outside git, prove row counts, run the restore inside a transaction that rolls back, confirm live counts unchanged. Record counts in `EVIDENCE.md` | Evidence shows before and after counts match; dump is not in git; phase 10 Done | Replace production data; commit the dump; print credentials |
| 11 | Kill-switch and heartbeat evidence | Not started | 4, 8, 9 | solo | Auto, owner go: with no marketplace write, flip `acts_enabled` off and show `brain-safe-act` refuses, then restore the seed. Call heartbeat in a way that does not fake a missed morning unless the check is read-only. Record both results in `EVIDENCE.md` | Evidence shows refuse-when-off and the heartbeat response; switch restored; phase 11 Done | Lower or raise an eBay qty; leave the kill switch off |
| 12 | Ops runbook | Not started | 6, 7, 10, 11 | X | Write `RUNBOOK.md`: how to read the switch, enter usage, what a `health` bell item means, how to confirm the 8 AM job, and where the audit and restore evidence live | Runbook exists and links the evidence; phase 12 Done | Deploy; change live settings |
| 13 | Indexes + plan close | Not started | 10, 11, 12 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row | All four statuses are Done (date); phase 13 Done | Mark Done with an open gated phase; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 3 governor helper | Phase 5 heartbeat mode | (wait) |
| Phase 6 security audit | Phase 7 restore checklist | (wait) |

**Solo:** 1, 4, 8, 9, 10, 11, 13

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
