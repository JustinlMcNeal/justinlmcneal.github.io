# KK Brain — trust and seatbelts

**Goal:** Put a global kill switch, per-act-type flags, failure-streak reset, and daily caps in `public.brain_settings`, make `brain-safe-act` fail closed when settings are unreadable, verify the 7 AM ET Pulse build actually fired and returned HTTP 200 (`mode:"heartbeat"`), and add the usage governor, security audit, transactional backup/restore drill, and DB-password rotation checklist every later write plan honors.

**Done when:** `brain_settings` and `brain_check_morning_pulse_health` are live with RLS and `service_role`-only RPC grants; `brain-safe-act` has zero hard-coded `DAILY_CAP`, refuses acts when settings are unreadable/disabled/unconfigured, trips `acts_enabled = false` after `fail_streak_limit` consecutive real write failures, and exposes admin-only `settings_update` (failing closed if `brainLog.ts` cannot log); `brain-ebay-pulse` `mode:"heartbeat"` runs before sensors and raises one linked `health` / `action` bell item if the 7 AM ET `store` build missed or failed by 7:30 AM ET; heavy work pauses when `usage_week_pct` is `null` or `>= 70`; `SECURITY-AUDIT.md`, `RESTORE-DRILL.sql` + `brain-backup-restore-drill.mjs`, `DB-PASSWORD-ROTATION.md`, `EVIDENCE.md`, and `RUNBOOK.md` exist and all gated drills pass with zero drift.

**Status:** Done (2026-12-07)

**Auto-chain:** off

**Auto-run-gated:** on

**Gated phases:** 9, 10, 11, 12

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · act log [`../../../../supabase/migrations/20261117_brain_act_log.sql`](../../../../supabase/migrations/20261117_brain_act_log.sql) · decision log [`../05-decision-log/README.md`](../05-decision-log/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Plan 04 hard-coded `DAILY_CAP = 10` inside `supabase/functions/brain-safe-act/index.ts`. There is no database kill switch, no per-act-type enable map, no anomaly auto-stop on repeated eBay write errors, and no usage governor in code. Meanwhile `brain-notifications-build-7am-et` (`scripts/supabase/brain-notifications-cron.sql`) queues an async `pg_net.http_post` at 7 AM ET: if the cron is disabled, misses the 7 AM ET hour, or `brain-ebay-pulse` returns HTTP 401/500/timeout, nothing alerts Justin. Later write plans (14–16, 28–30, 38–39) require these seatbelts before shipping.

## What the 2026-12-07 audit fixed

| Gap in the first draft | Fix in this version |
|---|---|
| Gated phases waited on Cursor Auto; PROMPTS chained via `next.ps1 -Send`; no `Auto-run-gated` line. | `**Auto-run-gated:** on` (Smojo runs 9–12 via local CLI); every phase uses `mark-phase.ps1 -Chain` / `Blocked` without `-Chain`. |
| Phase 1 Exit claimed free prefix `20261221` (Plan 08's slot). | Exit and findings lock on free prefix `20261222`. |
| `theme: "health"` bells were untyped and undirected. | Phase 7 adds `health` to `PulseItem["theme"]` and `THEME_LEVERS.health` (Plan 10 owns `BELL_THEME_PAGES.health` deep-link; until then falls back to admin index). |
| Optional `deno check` looked like an Exit dependency; Phase 5 `dbConnect` path was fuzzy. | Node self-test only (Deno optional); drill imports `scripts/supabase/dbConnect.mjs`. |
| Pulse edit race with Plan 08 (`runRevivePass`) was easy to miss. | How-to-execute serializes Plan 08 pulse wire/deploy before Plan 09 phase 7/10 (or one combined pulse deploy). |

## Not this plan

- The Admin Brain page UI (`pages/admin/brain.html` and `js/admin/brain/usage.js` belong to Plan 10; this plan ships `brain_settings` + `settings_update` that Plan 10 calls).
- Web Push auth hardening, chat, or email retirement (Plan 11 — Phase 8 audits `send-push-notification` and hands off the fix to Plan 11).
- Price, ads, title, bundle, qty-raise, or end-listing acts.
- Actually rotating the Postgres password on live (Phase 5 writes the repo-grounded checklist; plan close does not wait on rotation).
- Any new Edge Function (`config.toml` stays at its current function count after the 2026-12-05 100-function cap `402`). Extend `brain-safe-act` and `brain-ebay-pulse`.
- Editing `js/shared/adminNav.js` (Plan 10 wires `BELL_THEME_PAGES.health`).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 04 and 05 `Done` (`_shared/brainLogCore.ts`, `_shared/brainLog.ts`, `brain_decisions`, `brain_act_log`, `brain_notifications` live). Phase 1 stops if any prerequisite is missing. |
| Schema & seed | Migration `20261222_brain_settings.sql`: singleton `public.brain_settings` (`id = 1` check), `acts_enabled` (`true`), `act_type_enabled` (`{"ebay_qty_lower": true}`), `daily_caps` (`{"ebay_qty_lower": 10}`), `fail_streak_limit` (`3`, check `1..20`), `streak_reset_at` (`now()`), `usage_week_pct` (`null`, check `0..100`), `usage_entered_at` (`null`), `updated_at`, `updated_by`. |
| Fail-closed gate | Missing row, DB error, malformed JSONB, `acts_enabled !== true`, `act_type_enabled[actType] !== true`, or missing/invalid `daily_caps[actType]` refuses every `preview`, `confirm`, and `undo` (`settings_unavailable`, `kill_switch_off`, `act_type_disabled`, `daily_cap_unconfigured`, `daily_cap_reached`). Never fall back to `10`. |
| Cap count | Counts `applied` + `undone` rows in `brain_act_log` since start of today in `America/New_York` for that act family (`ebay_qty_lower` + `ebay_qty_undo` for lower acts, plus optional `daily_caps._global` across all acts if configured). |
| Anomaly stop | Counts consecutive real write failures in `brain_act_log` (`created_at >= streak_reset_at`, ignoring `previewed` and non-write `failed` rows whose `error` starts with `no_op:`, `dry_run:`, or `live_patch_disabled:`; reset on any `applied` or `undone` row). At `>= fail_streak_limit`, sets `acts_enabled = false`, logs `approved -> acted` via `brainLog.ts` (`actor: "governor"`, `lever: "kill_switch"`, `usage_class: "light"`), and upserts one `health` / `action` bell row with `decision_id` linked. Re-enabling `acts_enabled = true` via `settings_update` bumps `streak_reset_at = now()`. |
| `settings_update` contract | Admin-only `POST` on `brain-safe-act` (`requireAdminJson` + `admin.userId`, works even when `acts_enabled` is `false`; optional `is_test?: boolean` tags synthetic drill decisions `is_test = true` so `v_brain_decisions_recent` stays clean). Shallow-merges validated `act_type_enabled` and `daily_caps` keys so future plans' flags are never wiped. Calls `insertDecision(..., { status: "approved", actor: "admin", lever: "settings", usage_class: "light", is_test })` **before** updating `brain_settings` (refuses `decision_log_failed` if audit insert fails), then updates `brain_settings` and calls `transitionDecision(..., "acted")` (or `"failed"` if the DB update errored). |
| Usage governor | Manual `usage_week_pct` on `brain_settings`. When `null`, unreadable, or `>= 70`: `heavyAllowed = false`, `lightAllowed = true`. Exposes advisory `usageStale` when `usage_entered_at` is `null` or `> 7` days old. Higgsfield, Apify, Twilio, and Plaid keep separate budgets. |
| Heartbeat & PostgREST | PostgREST only exposes `public`, and `pg_cron` logs a `0 rows` `succeeded` run during the 6 AM EST DST-guard hour while `pg_net.http_post` queues asynchronously. Migration adds `SECURITY DEFINER` RPC `public.brain_check_morning_pulse_health(p_check_at)` (`service_role` only) checking `cron.job` active, `cron.job_run_details` at hour `7` ET (`succeeded` + `1 row%`), and `net._http_response` (`status_code = 200`, not timed out, `CASE WHEN ... pg_input_is_valid(content, 'jsonb') THEN ... END` safe JSON check for `ok:true, mode:"store", dry_run:false, created_for_date=et_date`). `mode:"heartbeat"` in `brain-ebay-pulse` runs **before** `runAllSensors` (light; survives sensor crashes), supports `dry_run: true`, does nothing before 07:30 ET or when healthy, and on failure inserts a linked `proposed` decision (`actor: "heartbeat"`, `lever: "health"`) **then** one `health` / `action` bell row with that `decision_id` (`dedupe_key = "<etDate>:health-missed-pulse-7am"`). If either write fails, return HTTP 500 with the `health` payload (no silent fail-open that leaves a null-`decision_id` bell and breaks `brain-decisions-check.sql`). Scheduled for 8:00 AM ET (`0 12,13 * * *` UTC, ET hour `= 8`, `timeout_milliseconds := 60000`). |
| Health theme | Phase 7 adds `health` to `PulseItem["theme"]` in `_shared/brainPulseUtils.ts` and `THEME_LEVERS.health` in `_shared/brainLogCore.ts` (map to a light ops lever such as `"health"`). Does **not** edit `js/shared/adminNav.js` — Plan 10 owns `BELL_THEME_PAGES.health` (until then bells fall back to admin index). |
| Auth hardening | `requireAdminJson` in `_shared/amazonAuthUtils.ts` previously trusted unverified base64 `decodeJwtRole(authHeader) === "service_role"` — an auth bypass on `verify_jwt = false` functions like `brain-ebay-pulse`. Harden `requireAdminJson` (and `brain-ebay-pulse`) so `service_role` requires a constant-time match against `Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")`, audit other `decodeJwtRole` callers in `SECURITY-AUDIT.md`, and verify forged unsigned `service_role` JWTs return `401` in Phase 10. |
| RLS | Copy `20261117_brain_act_log.sql`: RLS enabled, `REVOKE ALL` from `PUBLIC, anon, authenticated`, `GRANT SELECT` to `authenticated` (`COALESCE(public.is_admin(), false)`), `service_role` all. Zero `authenticated` write grants. |
| Ban risk & SOT | Zero marketplace calls in this plan. Admin stock and Orders-page profit SOT unchanged; do-not-list and never-auto-end rules unchanged. |

## Downstream contract (Plans 07, 10, 11, 14–16, 18, 26–30, 37–40)

- **Table `public.brain_settings` (`id = 1`):** `acts_enabled`, `act_type_enabled`, `daily_caps`, `fail_streak_limit`, `streak_reset_at`, `usage_week_pct`, `usage_entered_at`, `updated_at`, `updated_by` (admin `SELECT` via RLS for Plan 10 `js/admin/brain/usage.js`; later altered cleanly by Plans 11, 37, 38).
- **Helpers `_shared/brainGovernorCore.ts` + `_shared/brainGovernor.ts`:** `loadGovernorState`, `checkActGate`, `isHeavyAllowed`, `isFlagEnabled` (used by Plan 26 `analytics_views`), `countActWritesToday`, `tripKillSwitchOnStreak`, `validateAndMergeSettingsPatch`.
- **Mode `settings_update` on `brain-safe-act`:** `{ mode: "settings_update", acts_enabled?, act_type_enabled?, daily_caps?, fail_streak_limit?, usage_week_pct?, note?, is_test? }` — ready for Plan 10's Usage tab and Plan 39's `preflight_required` hook (`is_test: true` keeps drill rows out of admin views).

## Constraints & Security callouts

- **Shared files touched:** `_shared/amazonAuthUtils.ts` (`requireAdminJson` fix), `brain-safe-act/index.ts` (Phase 6), `brain-ebay-pulse/index.ts` (Phase 7), `_shared/brainPulseUtils.ts` + `_shared/brainLogCore.ts` (`health` theme only). Adds `20261222_brain_settings.sql`, `_shared/brainGovernorCore.ts`, `_shared/brainGovernor.ts`, `scripts/brain/brain-governor-selftest.mjs`, `scripts/brain/brain-backup-restore-drill.mjs`, `scripts/supabase/brain-heartbeat-cron.sql`, `scripts/supabase/schedule-brain-heartbeat-cron.mjs`, `scripts/supabase/brain-settings-{selftest,check,rollback}.sql`, and plan docs (`SECURITY-AUDIT.md`, `RESTORE-DRILL.sql`, `DB-PASSWORD-ROTATION.md`, `EVIDENCE.md`, `RUNBOOK.md`).
- **Pure core:** `_shared/brainGovernorCore.ts` uses erasable TypeScript only (no `enum`, `namespace`, or parameter properties) and zero Deno/URL imports so Node 24 runs `scripts/brain/brain-governor-selftest.mjs` directly (never require `deno`; never use `node:*` imports inside `supabase/functions/`).
- **Rollout order (gated, `Auto-run-gated: on`):** apply schema + SQL self-test + RLS audit (9) → deploy both functions + 401/forged-JWT checks (10) → backup/restore + kill-switch + heartbeat dry-run drills (11) → schedule 8 AM cron last (12). Workers run Phases 1–8 first, then Smojo executes Phases 9–12 strictly sequentially (`solo`) under owner standing go (2026-12-07: internal DB/Edge/cron only; zero marketplace writes, zero spend, zero email/push, zero push to `main`).
- Do not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run Phases 6, 7, or 10 beside another active plan editing `brain-safe-act/index.ts` or `brain-ebay-pulse/index.ts` (preserve any `score` / `evaluate` / Plan 08 `runRevivePass` already in pulse).
- Restore drill writes dumps outside the git repo (`~/.kk-brain-backups/`), disables/re-enables user triggers inside one `BEGIN ... ROLLBACK` transaction in FK order, and never replaces production data or commits dump files.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| How is weekly usage entered (manual number vs estimate)? | Manual `usage_week_pct` via `settings_update` (Brain page form in Plan 10) |
| How many consecutive failed act writes flip the kill switch? | `3` (`fail_streak_limit` check `1..20`) |
| Seed the kill switch on or off? | `acts_enabled = true` for `ebay_qty_lower` only (cap `10`); every other act type off; unreadable settings refuse all acts |
| Rotate the DB password inside this plan? | No — ship repo-grounded `DB-PASSWORD-ROTATION.md`; plan close does not wait on rotation |

## Parallel chats

```text
OK:   Wave 3 (A): phases 3 + 4 + 5 dispatched together by next.ps1 (governor core+helper, heartbeat cron files, SQL test/check/rollback + restore/password docs)
OK:   File work beside Plan 08 phases 1–6 (disjoint paths)
NOT:  solo phases beside anything; beside another plan editing brain-safe-act, brain-ebay-pulse, or _shared/amazonAuthUtils.ts
NOT:  Phase 7 or 10 beside Plan 08 phase 7 or 9 (shared brain-ebay-pulse)
```

Up to 3 chats (`Parallel = A` in Wave 3). See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## How to execute

1. Leave `Auto-chain: off` until Justin promotes the plan. Prefer Plan 08 pulse wire (phase 7) and deploy (phase 9) finished — or one combined `brain-ebay-pulse` deploy — before this plan's phase 7 / gated phase 10.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 09-trust-and-seatbelts"`. Smojo verifies 04+05 are `Done` and no conflicting shared-file plan is `Active` on `brain-safe-act` / `brain-ebay-pulse` / `amazonAuthUtils.ts`, sets `**Status:** Active`, `**Auto-chain:** on`, and `**Auto-run-gated:** on` across this README and indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/trust-and-seatbelts phase N` (one phase per chat; Wave 3 updates `PHASES.md` atomically via `mark-phase.ps1`).
4. Phases 1–8 write docs, SQL, shared code, and offline Node self-tests; Phases 9–12 run sequentially (`solo`) using `scripts/supabase/brain-exec-sql.mjs`, `scripts/supabase/invoke-brain-pulse.mjs` (`--mode heartbeat`), `supabase functions deploy`, and `schedule-brain-heartbeat-cron.mjs`, recording live proofs in `EVIDENCE.md`.
5. Phase 14 sets Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` here, plus `Done (YYYY-MM-DD)` in `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#09-trust-and-seatbelts`](../INSPIRATION.md#09-trust-and-seatbelts). Sources: [`../inspiration/`](../inspiration/).

## Phase 1 findings

Recorded 2026-12-07 by Smojo (read-only pass; no code, SQL, deploy, or marketplace calls).

- **Prereqs:** `04-safe-acts` and `05-decision-log` Status both start with `Done (2026-12-07 ...)`; `_shared/brainLogCore.ts` and `_shared/brainLog.ts` exist. All four Phase 1 migrations (`20261116_brain_notifications.sql`, `20261117_brain_act_log.sql`, `20261208_brain_decisions.sql`, `20261209_brain_decisions_triggers.sql`) are present.
- **(1) Cap rule:** `brain-safe-act/index.ts` hard-codes `const DAILY_CAP = 10` (line ~47). `countActsToday` counts `brain_act_log` rows with `status IN ('applied','undone')` and `created_at >= easternDayStartIso()` (start of today in `America/New_York`). It currently has **no act_type filter** (counts every act family); undo also checks `cap.used + 1 > DAILY_CAP` and refuses `daily_cap_reached`. Phase 6 replaces this with `daily_caps[actType]` per family (`ebay_qty_lower` + `ebay_qty_undo`) plus optional `_global`.
- **(2) Non-write `failed` prefixes:** outcome rows log `failed`/`no_op` with reasons starting `no_op:`, `dry_run:` (patch disabled or sync ran as preview), and `live_patch_disabled:` (`EBAY_ENABLE_LIVE_QUANTITY_PATCH` off). Confirm also refuses early with code `live_patch_disabled`. These must never count toward the anomaly streak.
- **(3) Decision rules:** `brainLogCore.ts` `validateDecisionInsert` throws unless a new decision starts at `proposed` or `approved` (so `settings_update` inserts `approved` then transitions to `acted`/`failed`; heartbeat inserts `proposed`). `scripts/supabase/brain-decisions-check.sql` has `check_2_bell_rows_null_decision` and `check_3_act_rows_null_decision` (must stay 0), so every new bell/act row needs a `decision_id`. `THEME_LEVERS` exists in `brainLogCore.ts` (no `health` key yet; unknown themes map to `other`).
- **(4) 7 AM job:** `brain-notifications-build-7am-et` in `scripts/supabase/brain-notifications-cron.sql` runs `net.http_post` (`timeout_milliseconds := 60000`) guarded by `WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 7`, so the off-hour (6 AM EST) run logs `succeeded` with `0 rows`; the HTTP call is async and lands in `net._http_response`. `supabase/config.toml` exposes `schemas = ["public", "graphql_public"]` only, so `cron`/`net` must be read via a `public` `SECURITY DEFINER` RPC.
- **(5) Pulse modes:** `brain-ebay-pulse/index.ts` has `type Mode = "preview" | "send" | "store" | "score" | "evaluate"`; `score` and `evaluate` (with Plan 08 `runRevivePass`, imported from `_shared/brainRevive.ts`) branch before `items = await runAllSensors(service)` (~line 388). Auth: `requireCronSecret` (`x-cron-secret` or `Bearer CRON_SECRET`), else `requireAdminJson`. Phase 7 must preserve score/evaluate/revive and add `heartbeat` before `runAllSensors`.
- **(6) Auth bypass:** `_shared/amazonAuthUtils.ts` `requireAdminJson` returns `{ ok: true, userId: null }` when `decodeJwtRole(authHeader) === "service_role"` — an unverified base64 decode, so a forged unsigned JWT passes on `verify_jwt = false` functions (incl. `brain-ebay-pulse`). Phase 7 hardens it (constant-time match vs `SUPABASE_SERVICE_ROLE_KEY`). Other `decodeJwtRole` callers for the Phase 8 audit: `amazon-auth-status`, `analytics-aggregate`, `ebay-manage-ads`, `ebay-manage-listing`, `ebay-refresh-token`.
- **(7) Functions:** `supabase/config.toml` has 17 `[functions.*]` entries; this plan adds no Edge Function (extends `brain-safe-act` + `brain-ebay-pulse`). `scripts/supabase/dbConnect.mjs` exports `connectPgClient`, `runLinkedSql`, `runLinkedSqlFile`, `POOLER_HOST` (`aws-0-us-west-2.pooler.supabase.com`) for the Phase 5 drill.
- **(8) Schema slot:** no `supabase/migrations/20261222*` file exists and no migration references `brain_settings` — table does not exist yet; prefix `20261222` is free.
- **Indexes:** `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md` already list this plan `Active`; README keeps `**Auto-chain:** on` and `**Auto-run-gated:** on`.

## Phase 6: brain-safe-act seatbelts (refusal codes + `settings_update` contract)

Wired 2026-12-07 in `supabase/functions/brain-safe-act/index.ts` (not deployed). The hard-coded `DAILY_CAP = 10` and the local `countActsToday` / `easternDayStartIso` were removed; the gate now comes only from `brain_settings` via `_shared/brainGovernor.ts`. Nothing falls back to `10`.

### Act gate (preview, confirm, undo)

- `loadActGate(service, actType)` calls `loadGovernorState` -> `countActWritesToday` (only when settings are readable; `includeGlobal` = `hasGlobalCap`) -> `checkActGate`. It runs in `handle` for `preview` / `confirm` (act type `ebay_qty_lower`, after the bell/product/do-not-list/recompute checks and before the preview-vs-confirm split) and in `handleUndo` (act type `ebay_qty_undo`, which gates on the `ebay_qty_lower` family; after the row/age/do-not-list checks and before any eBay call).
- Gate order (from `checkActGate`): `settings_unavailable` -> `kill_switch_off` -> `act_type_disabled` -> `daily_cap_unconfigured` -> `daily_cap_reached`. A failed act-count read passes `counts = null`, which `checkActGate` turns into `settings_unavailable` (the old `cap_lookup_failed` 500 is gone).
- Preview: a gate refusal is returned inside the preview body as `ok: true`, `mode: "preview"`, `can_confirm: false`, `refusal: { error, reason }`, `cap: null` (no `previewed` rows are logged). `adminNav.js` shows `safeActMessage(p.refusal)`, which falls back to the `reason` text for codes it does not know.
- Confirm / undo: a gate refusal returns HTTP 200 `{ ok: false, error: <gate code>, reason }` (confirm also spreads the summary). `adminNav.js` reads `res.error` / `res.reason` on both 2xx and non-2xx responses.
- Request-size check (kept from Plan 04): when the gate passes but the request needs more writes than `remaining` (confirm: `acts.length`; undo: 1 is always covered once the gate passes), the refusal is `daily_cap_reached` with reason `"<used>/<limit> <family> act writes used today (<remaining> left); this act needs <n>."`.
- `cap` in responses is now `{ used, limit, remaining, family, global_cap, global_used }` where `limit` = `daily_caps[family]` (`adminNav.js` reads `cap.remaining` / `cap.limit`). `cap` is `null` when the gate refused.

| Refusal code | HTTP | Where | Meaning / reason text |
|---|---|---|---|
| `settings_unavailable` | 200 | preview (in `refusal`), confirm, undo, `settings_update` | `brain_settings` row missing/unreadable/malformed, or today's act count could not be read. Reason: "Brain settings are unreadable, so every act is refused (...)" / "Could not count today's acts ...". For `settings_update`: "Brain settings are unreadable, so settings were not changed." |
| `kill_switch_off` | 200 | preview, confirm, undo | `acts_enabled !== true`. Reason: "The Brain kill switch is off (acts_enabled = false)." |
| `act_type_disabled` | 200 | preview, confirm, undo | `act_type_enabled[family] !== true`. Reason: "Act type <family> is not enabled." |
| `daily_cap_unconfigured` | 200 | preview, confirm, undo | `daily_caps[family]` missing/invalid, or `_global` present but invalid. Never assumes `10`. |
| `daily_cap_reached` | 200 | preview, confirm, undo | Family (or `_global`) cap used up today (ET), or this request needs more writes than remain. |
| `invalid_settings_payload` | 400 | `settings_update` | Bad patch (unknown key, wrong type, out-of-range value, or no settings fields). Body adds `errors: string[]`. |
| `decision_log_failed` | 500 | `settings_update` | The approved audit decision could not be inserted; `brain_settings` was **not** changed. |
| `settings_write_failed` | 500 | `settings_update` | Audit decision logged, but the `brain_settings` update errored or matched no row; the decision is moved `approved -> failed`. Body adds `decision_id`. |

### Anomaly stop (`kill_switch_tripped`)

- Confirm: `logAct` flags `sawRealWriteFailure` when it successfully logs a `failed` row that `isRealWriteFailureRow` counts (error not starting `no_op:`, `dry_run:`, `live_patch_disabled:`). After the write loop, `tripKillSwitchOnStreak(service, { trigger: "safe_act_confirm" })` runs only if that flag is set.
- Undo: after the undo `brain_act_log` row is inserted, if the restore failed and the logged row is a real write failure, `tripKillSwitchOnStreak(service, { trigger: "safe_act_undo" })` runs.
- Both confirm responses (ok and `act_failed`) and both undo responses (ok and `undo_failed`) include `kill_switch_tripped: boolean` = `TripResult.tripped` (true only when this call flipped `acts_enabled` to false). Trip logging/bell errors are console-logged by the function; acts stay off.

### `settings_update` contract

Admin-only `POST` to `brain-safe-act`: `requireAdminJson` must pass and `admin.userId` must be a signed-in admin (service key -> `admin_user_required` 403). Not gated by the kill switch, so it works while `acts_enabled = false`.

Request body:

```json
{
  "mode": "settings_update",
  "acts_enabled": true,
  "act_type_enabled": { "ebay_qty_lower": true },
  "daily_caps": { "ebay_qty_lower": 10, "_global": 20 },
  "fail_streak_limit": 3,
  "usage_week_pct": 45,
  "note": "optional, <= 500 chars, stored in the decision rationale",
  "is_test": false
}
```

- All patch fields are optional, but at least one settings field is required. `act_type_enabled` / `daily_caps` are shallow-merged key by key (other keys kept). `daily_caps.<key>: null` removes that cap (that type then refuses `daily_cap_unconfigured`). `usage_week_pct: null` clears usage. Unknown keys are rejected. Validation = `validateAndMergeSettingsPatch`.
- `is_test: true` tags the audit decision `is_test = true` (synthetic drills); any other value than boolean is rejected.

Flow: read `brain_settings` (`loadGovernorState`; unreadable -> `settings_unavailable`) -> validate/merge -> `insertDecision(service, { actor: "admin", lever: "settings", usage_class: "light", status: "approved", platform: "all", proposal, rationale, metrics_before, is_test })` (throws -> `decision_log_failed`, no settings write) -> update `brain_settings` `id = 1` with the merged columns + `updated_at = now`, `updated_by = admin.userId`, `usage_entered_at = now` when `usage_week_pct` was in the patch, `streak_reset_at = now` when `acts_enabled` went false -> true -> on write error: `transitionDecision(service, id, "failed", ...)` and `settings_write_failed`; on success: `transitionDecision(service, id, "acted", "admin settings_update: <changed keys>", { metrics_after })`.

Success response (HTTP 200):

```json
{
  "ok": true,
  "mode": "settings_update",
  "settings": { "id": 1, "acts_enabled": true, "act_type_enabled": {}, "daily_caps": {}, "fail_streak_limit": 3, "streak_reset_at": "...", "usage_week_pct": null, "usage_entered_at": null, "updated_at": "...", "updated_by": "<admin uuid>" },
  "decision_id": "<uuid>",
  "changed_keys": ["acts_enabled"],
  "streak_reset": true,
  "is_test": false
}
```

- If the settings write succeeded but the `approved -> acted` transition failed, the response is still `ok: true` with an extra `decision_transition_error` string (the decision stays `approved`).
- Refusal responses: `{ ok: false, error: "invalid_settings_payload" | "settings_unavailable" | "decision_log_failed" | "settings_write_failed", reason, errors?, detail?, decision_id? }`.

Offline check: `node scripts/brain/brain-governor-selftest.mjs` -> 97 passed, 0 failed (exit 0). Deno is not installed; the function was reviewed by diff only.


## Phase 12: 8 AM ET heartbeat cron (live 2026-12-07)

`brain-pulse-heartbeat-8am-et` (jobid 112) is scheduled and active: `0 12,13 * * *` UTC with the America/New_York hour = 8 guard, POSTing `{"mode":"heartbeat"}` to `brain-ebay-pulse` (timeout 60 s). The 7 AM job `brain-notifications-build-7am-et` (jobid 109) is untouched and active. Evidence: [EVIDENCE.md](EVIDENCE.md#phase-12---8-am-et-heartbeat-cron-2026-12-07-smojo-auto-run-gated).
