# KK Brain evals: runbook

## Summary

This runbook covers how to record a preflight, run the weekly eval, and turn an act type on through the `settings_update` preflight gate. It was written in plan 39 phase 4. The code exists, but it has not been applied or deployed yet (phase 5 does that).

## Current Status

- [x] [DONE] `brain-safe-act` `settings_update` preflight gate (phase 4, offline).
- [x] [DONE] `brain-ebay-pulse` modes `eval_weekly` and `eval_preflight` (phase 4, offline).
- [ ] [TODO] Apply migrations `20270226`, `20270226b`, `20270226c` and deploy both functions (phase 5).
- [ ] [TODO] Live proof in `EVIDENCE.md` (phase 5).

## Scope

| Piece | Where | What it does |
|---|---|---|
| Golden cases | `brain_golden_cases` (seed in `GOLDEN.json`) | Frozen inputs plus the expected actionable result |
| Pure rules | `supabase/functions/_shared/brainEvalCore.ts` | Replay rule, `decidePreflight`, `enablingActTypes`, `buildEvalResult`, `evalFailDedupeKey` |
| Eval runs | `brain_eval_runs` (`kind` golden / quality / preflight) | One row per run; `result` has `cases_total`, `cases_matched`, `quality_score`, `cases[]` |
| Gate | `brain-safe-act` `settings_update` | Refuses `preflight_required` when an act type goes off or missing to on without a fresh passing preflight |
| Weekly eval | `brain-ebay-pulse` `mode: "eval_weekly"` | Replays golden cases, inserts one `golden` row, and on failure writes one health decision and bell |
| Preflight | `brain-ebay-pulse` `mode: "eval_preflight"`, `act_type` | Replays golden cases and inserts one `preflight` row for that act type (no bell) |

## Out of Scope

- No new Edge function and no new cron. Weekly mode runs on demand or from the existing heartbeat. A cron added later must send `x-cron-secret`.
- No eBay calls. The replay reads `brain_golden_cases` only.
- This plan never turns a flag off.

## Gate rules (`settings_update`)

- Only keys in `act_type_enabled` that go from **off or missing to on** are checked.
- Each of those keys needs its **newest** `kind = 'preflight'` row for that `act_type` to have `passed = true` and to be newer than **7 days**.
- A real request counts only non-test preflights (`is_test = false`). An `is_test` request also counts test preflights.
- Flags that are already on are not checked and stay on. **Turning a flag off is never blocked.**
- If `brain_eval_runs` can't be read, the request is refused (fail closed, reason `preflight_unreadable`).
- A refusal returns `{ ok: false, error: "preflight_required", act_types: [{ act_type, reason, run_created_at }] }`. A refused request logs no decision and writes nothing to `brain_settings`.
- The gate runs after payload validation and before the audit decision insert.

## Checklist: turn on a new act type

- [ ] Run the offline checks: `node scripts/brain/eval-replay.mjs` and `node scripts/brain/39-brain-evals-selftest.mjs` (both exit 0).
- [ ] Record a preflight: POST `brain-ebay-pulse` `{ "mode": "eval_preflight", "act_type": "<act_type>" }` with `x-cron-secret` or the service key. Check that the response has `passed: true` and a `run_id`.
- [ ] Within 7 days, run `brain-safe-act` `{ "mode": "settings_update", "act_type_enabled": { "<act_type>": true } }` as an admin.
- [ ] If the response is `preflight_required`, read `act_types[].reason`, fix the cause, and record a new preflight.

## Checklist: weekly eval

- [ ] Dry run (an admin session may do this): `{ "mode": "eval_weekly", "dry_run": true }`. It returns the summary and `would_insert`, with `written: 0`.
- [ ] Real run: `{ "mode": "eval_weekly" }` with `x-cron-secret` or the service key. An admin JWT without `dry_run` gets a 403 `cron_secret_required`.
- [ ] Test run: add `"is_test": true`. The row is saved with `is_test = true`. On failure the health decision uses `eval-fail:<date>:test` and no bell rings.
- [ ] On failure (a mismatch, no golden cases, golden cases unreadable, or a failed insert), check that the one health decision `eval-fail:<YYYY-MM-DD>` (Eastern) and one `health` bell exist. A second failure on the same Eastern day doesn't add another.

## Verification Steps

- [ ] `SELECT kind, act_type, passed, is_test, created_at FROM brain_eval_runs ORDER BY created_at DESC LIMIT 10;`
- [ ] `SELECT * FROM v_brain_decision_quality;` shows `last_quality_score` (1 = every golden case matched).
- [ ] `SELECT * FROM v_brain_sensor_false_positives;` is empty when the newest golden run passed.
- [ ] `SELECT dedupe_key, status FROM brain_decisions WHERE dedupe_key LIKE 'eval-fail:%' ORDER BY created_at DESC LIMIT 5;`
- [ ] Every existing flag in `brain_settings.act_type_enabled` is unchanged after any gate test.

## Risks / Concerns

- [ ] [RISK] A stale preflight (older than 7 days) blocks turning a flag on until a new one is recorded. This is by design.
- [ ] [RISK] Golden cases are frozen inputs. Add a new case whenever a sensor makes a new real mistake.
- [ ] [SECURITY] Both eval modes need the cron secret or the service key for real writes. `brain_eval_runs` is admin SELECT only, and the service role writes.

## Final Status

Phase 4 code and runbook are written offline. Not applied, not deployed, no flag changed.

## Update Log

### 2026-12-14

- [x] Runbook written (plan 39 phase 4).
