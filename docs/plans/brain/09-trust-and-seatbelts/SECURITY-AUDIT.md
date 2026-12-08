# KK Brain: pre-deploy security audit (Plan 09 phase 8)

**Scope:** repo audit only, of the working tree at `D:\SMOJO\Online\Buisness\kk6\justinlmcneal.github.io`. Date: 2026-12-07, about 8:30 PM ET. Nothing was deployed, applied, granted, or called live. Phase 7 edits are still uncommitted in the working tree (`_shared/amazonAuthUtils.ts`, `_shared/brainLogCore.ts`, `_shared/brainPulseUtils.ts`, `brain-ebay-pulse/index.ts`).
**Method:** I read every `supabase/migrations/*brain*.sql` file, `supabase/config.toml`, `_shared/amazonAuthUtils.ts`, `brain-ebay-pulse/index.ts`, `brain-safe-act/index.ts`, `_shared/brain*.ts`, and the auth path of `send-push-notification/index.ts`. I grepped `supabase/functions/` and `scripts/` for decodeJwtRole copies and secrets. Results list **file paths and line numbers only**. This file contains no secret values.
**Applied status:** each migration header says "NOT APPLIED", but Plan EVIDENCE files show 20261116 through 20261221 are live: 03 notifications, 04 act_log (`04-safe-acts/EVIDENCE.md:5`), 05 decisions + triggers + backfill (`05-decision-log/EVIDENCE.md:8,15`), 06 sku_scores (`06-sku-score/EVIDENCE.md:8`), 07 experiments (`07-learning-loop/EVIDENCE.md:7`), and 08 revive board (`08-revive-workflow/EVIDENCE.md:7`). **`20261222_brain_settings.sql` is NOT APPLIED.** Gated phase 9 will apply it.

---

## 1) Database objects

Notes:
- Supabase default privileges give new `public` tables, views, and functions to `anon` and `authenticated` **directly**, not only through PUBLIC. So each object below needs to revoke from `PUBLIC, anon` **and** from `authenticated`, and every object does.
- Every admin policy is `TO authenticated USING (COALESCE(public.is_admin(), false))`.
- Every service policy is `TO service_role USING (true) WITH CHECK (true)`.

### 1a) Tables (9)

| Table | Migration (line) | RLS | PUBLIC/anon revoked | authenticated grant | Policies | service_role | Applied |
|---|---|---|---|---|---|---|---|
| `brain_notifications` | 20261116 (:8) | on (:33) | yes (:36) | revoke all (:37), then **SELECT, UPDATE** (:38) | admin_select (:43), admin_update (:50, USING + WITH CHECK is_admin), service_role_all (:58) | ALL (:39) | yes |
| `brain_act_log` | 20261117 (:9) | on (:35) | yes (:38) | revoke (:39), then SELECT (:40) | admin_select (:45), service_role_all (:52) | ALL (:41) | yes |
| `brain_decisions` | 20261208 (:18) | on (:68) | yes (:70) | revoke (:71), then SELECT (:72) | admin_select (:76), service_role_all (:82) | ALL (:73) | yes |
| `brain_decision_events` | 20261208 (:92) | on (:108) | yes (:110) | revoke (:111), then SELECT (:112) | admin_select (:116), service_role_all (:122) | ALL (:113) | yes |
| `brain_metric_snapshots` | 20261208 (:131) | on (:148) | yes (:150) | revoke (:151), then SELECT (:152) | admin_select (:156), service_role_all (:162) | ALL (:153) | yes |
| `brain_sku_scores` | 20261219 (:19) | on (:56) | yes (:58) | revoke (:59), then SELECT (:60) | admin_select (:64), service_role_all (:70) | ALL (:61) | yes |
| `brain_sku_score_history` | 20261219 (:81) | on (:114) | yes (:116) | revoke (:117), then SELECT (:118) | admin_select (:122), service_role_all (:128) | ALL (:119) | yes |
| `brain_experiments` | 20261220 (:36) | on (:121) | yes (:124) | revoke (:125), then SELECT (:126) | admin_select (:130), service_role_all (:136) | ALL (:127) | yes |
| `brain_settings` | **20261222** (:25) | on (:59) | yes (:62) | revoke (:63), then SELECT (:64) | admin_select (:69), service_role_all (:76) | ALL (:65) | **NO (phase 9)** |

`brain_settings` is a singleton (`CHECK (id = 1)`). Its seed is `acts_enabled = true`, `ebay_qty_lower` on, cap 10, and `fail_streak_limit` 3. Only `service_role` writes it, through `brain-safe-act` `settings_update`. Admins can only read it.

Migration 20261210 (backfill) is data only and creates no objects. 20261208 (:171, :176) also adds the `decision_id` link columns and indexes on `brain_notifications` and `brain_act_log`.

### 1b) Views (7): all `security_invoker = true`

| View | Migration (line) | security_invoker | PUBLIC/anon revoked | authenticated | service_role | Applied |
|---|---|---|---|---|---|---|
| `v_brain_decisions_recent` | 20261208 (:188-189) | true | yes (:221) | revoke (:222), then SELECT (:223) | SELECT (:224) | yes |
| `v_brain_decisions_open` | 20261208 (:209-210) | true | yes (:226) | revoke (:227), then SELECT (:228) | SELECT (:229) | yes |
| `v_brain_sku_scores_heat` | 20261219 (:138-139) | true | yes (:185) | revoke (:186), then SELECT (:187) | SELECT (:187) | yes |
| `v_brain_experiments_active` | 20261220 (:337-338) | true | yes (:387) | revoke (:388), then SELECT (:389) | SELECT (:390) | yes |
| `v_brain_experiments_history` | 20261220 (:356-357) | true | yes (:392) | revoke (:393), then SELECT (:394) | SELECT (:395) | yes |
| `v_brain_failed_patterns` | 20261220 (:369-370) | true | yes (:397) | revoke (:398), then SELECT (:399) | SELECT (:400) | yes |
| `v_brain_revive_board` | 20261221 (:28-29) | true | yes (:100) | revoke (:101), then SELECT (:102) | SELECT (:103) | yes |

Because every view is security_invoker, the admin-only RLS on the base table applies to whoever reads the view. A non-admin `authenticated` user gets 0 rows.

### 1c) SQL functions (8)

| Function | Migration (line) | Kind | SECURITY DEFINER | `SET search_path = public` | EXECUTE revoked | EXECUTE granted | Applied |
|---|---|---|---|---|---|---|---|
| `brain_decisions_guard()` | 20261209 (:37) | trigger | no (invoker) | yes (:40) | PUBLIC, anon, authenticated (:264) | none (trigger) | yes |
| `brain_decisions_write_event()` | 20261209 (:94) | trigger | **yes** (:97) | yes (:98) | PUBLIC, anon, authenticated (:265) | none (trigger) | yes |
| `brain_notifications_link_decision()` | 20261209 (:128) | trigger | **yes** (:131) | yes (:132) | PUBLIC, anon, authenticated (:266) | none (trigger) | yes |
| `brain_notifications_owner_move()` | 20261209 (:164) | trigger | **yes** (:167) | yes (:168) | PUBLIC, anon, authenticated (:267) | none (trigger) | yes |
| `brain_expire_open_decisions(date, text[], boolean)` | 20261209 (:212) | RPC | **yes** (:219) | yes (:220) | PUBLIC, anon, authenticated (:259-260) | service_role (:261-262) | yes |
| `brain_experiments_guard()` | 20261220 (:146) | trigger | no (invoker) | yes (:149) | PUBLIC, anon, authenticated (:329) | none (trigger) | yes |
| `brain_decisions_experiment_unlock()` | 20261220 (:265) | trigger | **yes** (:268) | yes (:269) | PUBLIC, anon, authenticated (:330) | none (trigger) | yes |
| `brain_check_morning_pulse_health(timestamptz)` | **20261222** (:97) | RPC | **yes** (:103) | yes (:104) | PUBLIC (:262), then PUBLIC, anon, authenticated (:263) | service_role (:264) | **NO (phase 9)** |

- `brain_check_morning_pulse_health` reads `cron.job`, `cron.job_run_details`, and `net._http_response`, each guarded with `to_regclass`. It looks up the job name with a parameterized dynamic query (`$1`, :148). No string-built SQL from caller input was found.
- No brain_* function, view, or table is defined outside the `*brain*` migrations. I grepped every `.sql` file in `supabase/migrations/` and `scripts/` and found none.

**DB verdict:** All 9 tables, 7 views, and 8 functions meet the contract: RLS on, admin-only reads, writes by service_role only, invoker views, `search_path = public` on every function, and DEFINER RPCs callable by service_role only. Phase 9 still has to confirm the live state of `brain_settings` and `brain_check_morning_pulse_health` (`--audit-rls brain_settings`, plus checking that `anon` and `authenticated` cannot EXECUTE them).

---

## 2) Edge Functions and auth

### 2a) `_shared/amazonAuthUtils.ts`: phase 7 service_role fix

| Item | Lines | Status |
|---|---|---|
| `constantTimeEqual` (UTF-8 bytes, unequal length returns false, never throws) | :59-68 | OK |
| `bearerToken` | :71-74 | OK |
| `isServiceRoleBearer`: bearer must equal `SUPABASE_SERVICE_ROLE_KEY` (constant time), and returns false when the env var is unset | :81-87 | OK |
| `requireAdminJson` service branch now uses `isServiceRoleBearer`, not the unsigned `decodeJwtRole` | :145-149 | OK in the working tree. **Uncommitted and not deployed** (see F3) |
| User branch: `auth.getUser()` then `rpc("is_admin")`. Returns 401 or 403 | :151-167 | OK |
| `decodeJwtRole` is still exported (:38-53) but no longer used for authorization in this file | :38 | Info: remove or rename it later so nobody re-copies it |

`requireAdminJson` has 36 consumers. After the fix ships, each one only gets it when that function is **redeployed**.

### 2b) Brain Edge Functions (`config.toml` sets `verify_jwt = false` for both, :419-426)

| Function / mode | Gate (file:line) | Fail-closed behavior | Verdict |
|---|---|---|---|
| `brain-ebay-pulse` (all modes: `preview`, `send`, `store`, `score`, `evaluate`, `heartbeat`; `Mode` at :41) | :280 cron secret (`x-cron-secret` or `Bearer CRON_SECRET`, :44-49, false when unset). Otherwise :283 `requireAdminJson`, then :293 requires a verified admin `userId` **or** the exact service key (constant time). POST only (:267). Returns 500 when env is missing (:276) | `heartbeat` branches at :333 **before** the sensors run. Runs read-only on dry_run, before the window, or when healthy | OK after deploy. **F5** (Low): the cron secret compare uses `===`, not constant time (:47-48) |
| `brain-safe-act` `preview` | :1059-1066 `requireAdminJson`, then :1067-1070 refuses when there is no `userId` (service key and cron are rejected with `admin_user_required`). Allows only `stock_sync` bells with stock-oos-live / stock-over-live ids (:1115-1125) | `loadActGate` (:1173) returns `settings_unavailable`, `kill_switch_off`, `act_type_disabled`, `daily_cap_unconfigured`, or `daily_cap_reached` (:1194-1212) | OK |
| `brain-safe-act` `confirm` | Same admin-user gate. Forwards the **caller's admin bearer** to `sync-ebay-inventory-quantity` (:1373-1377), which uses `requireAdminJson` and default `verify_jwt` | Same gate (:1173). The streak kill switch trips after real write failures (`tripKillSwitchOnStreak`, :279) | OK |
| `brain-safe-act` `undo` | Same admin-user gate. `act_log_id` must be a UUID (:1095) | `loadActGate(UNDO_ACT_TYPE)` (:870) | OK |
| `brain-safe-act` `settings_update` | Same admin-user gate (:1089-1091) | Deliberately **not** kill-switch gated, so this is how `acts_enabled` gets turned back on. Refuses with `settings_unavailable` when settings are unreadable (:315-326). Logs a decision (:336-416) | OK. Plan 10 UI calls it |

There is no hard-coded `DAILY_CAP` in `brain-safe-act`. Caps come from `brain_settings.daily_caps` through `_shared/brainGovernor.ts`.

The `_shared/brain*.ts` files are brainExperiment(Core), brainGovernor(Core), brainLog(Core), brainPulseSensors, brainPulseUtils, brainRevive(Core), and brainScore(Core):
- None of them have `node:*` imports.
- None hold literal secrets.
- Only `brainPulseUtils.ts` reads env, and only the names `RESEND_API_KEY` and the email from/to addresses.

### 2c) Non-Brain functions still copying `decodeJwtRole` (grep of all of `supabase/functions/`: 5 local copies)

| Function | Copy / use (lines) | Trusts unsigned role for | config.toml block | Repo-implied verify_jwt | Risk |
|---|---|---|---|---|---|
| `amazon-auth-status` | :39 / :96 | skips the admin check | none | default **true** | Medium (bypass if ever deployed with `--no-verify-jwt`) |
| `analytics-aggregate` | :72 / :191-192 | skips the admin check | none | default **true** | Medium |
| `ebay-manage-ads` | :16 / :451 | skips the admin check, then makes **live eBay ad writes** | none | default **true** | Medium-High |
| `ebay-manage-listing` | :13 / :717 | skips the admin check, then makes **live eBay listing writes** | none | default **true** | Medium-High |
| `ebay-refresh-token` | :13 / :46 (`statusOnly` path only) | skips the admin check on status | none | default **true** | see **F1** (refresh path has no auth at all) |

None of the 5 are `verify_jwt = false` in `config.toml`. With the gateway's JWT check on, a forged unsigned token is rejected before it reaches the code, so the unsigned-claim trust can't be exploited today. That only holds if they were deployed without `--no-verify-jwt`. The live per-function setting is **not verifiable from the repo**. I found no repo doc that deploys these 5 with `--no-verify-jwt`; that flag shows up for `brain-*`, `amazon-auth-callback`, and `send-push-notification` (`11-push-and-chat/PROMPTS.md:165`).

### 2d) `send-push-notification` → hand off to Plan 11

- **There is no `config.toml` block, so the default is `verify_jwt = true`.** Any holder of the public anon key passes the gateway.
- **There is no caller check in the code.** Handler at :21. Creates a service-role client at :39/:53. `req.json()` at :55 accepts any `title`/`body`/`url`/`target` (`all` | `admin` | `customers`, :62-76). CORS is `*` (:15, :26).
- Impact: anyone can send arbitrary push notifications, including phishing URLs, to every customer and admin subscription.
- `11-push-and-chat/PROMPTS.md:165` deploys it with `--no-verify-jwt`. Once that lands, the function is fully unauthenticated unless the in-code check ships **in the same deploy**.
- Known legitimate callers:
  - `stripe-webhook/index.ts:802-806` calls it server-side with the service-role bearer.
  - `pages/admin/settings.html:727` calls it with the admin's user JWT.
- **Plan 11 must** gate on `isServiceRoleBearer(authHeader)` (constant-time exact key, which keeps `stripe-webhook` working) **or** `requireAdminJson` with a non-null admin `userId`, and refuse everything else with 401/403.

---

## 3) Credential and secret sweep (`supabase/functions/` + `scripts/`, 524 text files, `node_modules` excluded)

I printed only path:line and masked every match.

| Pattern | Hits |
|---|---|
| JWT (base64url header prefix) | 0 |
| Supabase new-style secret / publishable key prefixes | 0 / 0 |
| Stripe secret / restricted keys (live or test), webhook signing secrets | 0 |
| Postgres connection URL with an embedded password | 0 |
| Literal service-role key assignment | 0 |
| Literal password / `PGPASSWORD` / `DB_PASSWORD` | 0 |
| Generic long literal `api_key` / `secret` / `token` | 0 |
| Literal cron secret | 4 hits, **all placeholders** (the masked value is a placeholder token, not a real secret): `scripts/supabase/brain-experiment-eval-cron.sql:38`, `scripts/supabase/brain-heartbeat-cron.sql:43`, `scripts/supabase/brain-notifications-cron.sql:34`, `scripts/supabase/brain-sku-score-cron.sql:39` |

- `scripts/supabase/dbConnect.mjs:19,24` reads the DB password and URL **from env only**. There is no literal.
- The `schedule-*-cron.mjs` scripts substitute `CRON_SECRET` from env into a temp SQL file and then remove it (see `07-learning-loop/EVIDENCE.md:46`). The live `cron.job` command stores the secret server-side, readable only by privileged DB roles. That's accepted (F6).
- **Why `run-migration` was deleted:** it was retired on 2026-12-05 (`04-safe-acts/EVIDENCE.md:9`), together with `run-migration-inventory` and `db-check`. It was **public, had no auth, and contained a hardcoded DB connection string**, with no repo source and no callers. Its directory isn't in the tree or tracked by git. The DB-password rotation checklist (`DB-PASSWORD-ROTATION.md`, phase 5) exists for this reason.
- Not covered: git history, `docs/`, the front-end `js/`, and local `.env` / `bots.json` (never opened, by rule). The public anon key in front-end code is expected and is not a secret.

---

## 4) Findings and follow-ups

| # | Severity | Finding (paths only) | Recommended fix | Owner |
|---|---|---|---|---|
| F1 | **Critical** | `ebay-refresh-token/index.ts`: the refresh path (:84-191) has **no caller check** and returns the fresh eBay seller `access_token` in the response body (:184-189), with sell inventory, account, fulfillment, finances, and marketing scopes. Only the gateway's default `verify_jwt` stands in front of it, and the public anon key satisfies that. CORS is `*`. | Require `isServiceRoleBearer` **or** a verified admin user on every path. Stop returning `access_token` to the client (callers read it from `marketplace_tokens` server-side). Swap the local `decodeJwtRole` for the shared helper. | **NEEDS OWNER:** Justin to choose a hotfix plan. Recommend fixing before Plan 10 ships; Plan 11's auth sweep is the fallback |
| F2 | **High** | `send-push-notification`: no auth, arbitrary push to all subscribers. Plan 11 plans a `--no-verify-jwt` deploy. | In-code gate in the same deploy: service key (keeps `stripe-webhook:802-806` working) or admin user (keeps `settings.html:727` working) | **Plan 11** |
| F3 | **High (until deploy)** | The phase 7 `requireAdminJson` fix is uncommitted and not deployed. The live `brain-ebay-pulse` (`verify_jwt = false`) still runs the old helper, which trusts an unsigned `role: service_role` claim. The live `brain-safe-act` additionally refuses a null `userId`, if the deployed build matches the tree. | Deploy `brain-ebay-pulse` + `brain-safe-act` in phase 10 and run the 401 checks there (forged unsigned service_role token gets 401). Then redeploy the other 34 `requireAdminJson` consumers in batches | **Plan 09 phase 10**, then a follow-up redeploy (Plan 11/24) |
| F4 | Medium (Medium-High for the eBay write functions) | 5 local `decodeJwtRole` copies (§2c). They're safe only while `verify_jwt` stays true. | Replace with `isServiceRoleBearer`. Confirm live `verify_jwt` for the 5 in the dashboard (read-only) | Plan 11 auth sweep; Plan 40 re-audit |
| F5 | Low | `brain-ebay-pulse/index.ts:47-48` compares the cron secret with `===` | Use `constantTimeEqual` | Plan 09 follow-up / Plan 40 |
| F6 | Low (accepted) | The cron secret is inlined into the `pg_cron` job commands on the server side | Optionally move to Supabase Vault | Plan 40 |
| F7 | Low | `brain_notifications`: admins get column-wide `UPDATE` (20261116:38,50) | Optionally use a column-level grant (`dismissed_at`, `acted_at`) | Plan 10 |
| F8 | Info | `Access-Control-Allow-Origin: *` on shared JSON CORS (`amazonAuthUtils.ts:20`) and on push | Mitigated by bearer auth. Optionally pin the site origin | Plan 40 |
| F9 | Info | Migration headers 20261117-20261221 still say "NOT APPLIED" even though they're live | Comment-only cleanup | Plan 24 |
| F10 | Info | `20261222_brain_settings.sql` (`brain_settings`, `brain_check_morning_pulse_health`) is not applied yet | Apply plus self-test plus RLS audit | **Plan 09 phase 9** |

**Verdict for Plan 09:** the Brain DB objects and Brain function code are ready for gated phases 9-10. F1 and F2 are outside Brain and exist today, independent of this deploy. They need an owner decision and should not wait for Plan 40.


---

## Hotfix 2026-12-07 (owner-approved "Hotfix both now", 8:36 PM ET)

Closes **F1** (`ebay-refresh-token`) and **F2** (`send-push-notification`). Justin approved the hotfix at 8:36 PM ET. Deployed 8:52–8:58 PM ET. Nothing was pushed to git or main.

### What each function now requires
Both functions run one caller gate at the top of the handler, before any body parsing, DB read, or eBay/push work. OPTIONS preflight is answered before the gate. A caller passes if it is one of:
1. **Service role.** Either an exact constant-time match with the injected `SUPABASE_SERVICE_ROLE_KEY` (`isServiceRoleBearer`, plan 09 phase 7), or a bearer that Supabase Auth accepts as service role: `GET /auth/v1/admin/users` returns 200. This second check exists because Edge Functions now get the new `sb_secret_…` key as `SUPABASE_SERVICE_ROLE_KEY`, while `stripe-webhook` and local scripts still send the legacy JWT service key. Live probe of that Auth endpoint: legacy service key 200, anon key 403, forged unsigned JWT 401, cron secret 401.
2. **`CRON_SECRET`**, sent as `x-cron-secret` or `Bearer`, compared constant-time. On `ebay-refresh-token` the gateway (`verify_jwt = true`) rejects a non-JWT bearer before the code runs, so only the `x-cron-secret` form could work there, and only if a valid JWT is also sent. No cron job calls it.
3. **A signed-in admin user JWT**, verified by Supabase Auth `getUser()` plus `rpc("is_admin")` (`requireAdminJson`).

Everything else gets 401. A signed-in non-admin gets 403. The old local `decodeJwtRole` in `ebay-refresh-token` is removed, so an unverified role claim never authorizes.

- `ebay-refresh-token`: the gate covers both the `statusOnly` path and the refresh path. **The refresh response no longer includes `access_token`.** It returns only `success` and `expires_at`. The new token is still saved to `marketplace_tokens`. Also switched from `deno.land/std` `serve` to the built-in `Deno.serve`, because the Supabase bundler failed with deno.land **429 Too Many Requests**.
- `send-push-notification`: added `dryRun: true`. It is only reachable after the gate, returns the target and subscription count, and sends nothing and writes no log row. CORS allow-headers now include `x-cron-secret`.
- `pages/admin/settings.html`: the push composer now sends the signed-in admin session token instead of `Bearer ${""}`. `PRIVILEGED_ADMIN_ACTIONS_DISABLED = true` is unchanged, so the composer is still disabled in the UI. This HTML change only goes live on a GitHub Pages deploy from main, which was not done.

### Callers found
| Function | Caller | Auth it sends | Status after hotfix |
|---|---|---|---|
| `ebay-refresh-token` | `pages/admin/settings.html:771` (connection status, `statusOnly`) and `:904` (Refresh button), via `supabase.functions.invoke` | admin user JWT | kept working (admin JWT tested live) |
| `ebay-refresh-token` | `scripts/supabase/ebay-growth-quick-wins.mjs:65` | admin user JWT (magic-link session) | kept working |
| `send-push-notification` | `supabase/functions/stripe-webhook/index.ts:802-806` (new-order push, `target:"admin"`) | service-role bearer | kept working (legacy service key tested live, dryRun) |
| `send-push-notification` | `pages/admin/settings.html:727` (composer) | was `Bearer ${""}`, now admin session token | UI still disabled by its own flag |
No pg_cron job, DB function, or trigger calls either function (checked `cron.job` and `pg_proc` read-only).

### Versions and backups
| Function | Before | After | verify_jwt (live) |
|---|---|---|---|
| `ebay-refresh-token` | v58 (2026-08-02 21:33 ET) | **v60** (2026-12-07 20:58 ET) | true (unchanged; deployed without `--no-verify-jwt`, no config.toml block) |
| `send-push-notification` | v63 (2026-03-15 17:21 ET) | **v65** (2026-12-07 20:58 ET) | false (unchanged; deployed with `--no-verify-jwt`) |
Backup of the live code before the hotfix: `~/.kk-brain-backups/pre-hotfix-edge/20261207-204413/deployed/` (`supabase functions download <fn> --use-api`, run in that folder, not the repo root), plus `repo-HEAD-functions.zip` and `working-tree/`. The deployed code after the hotfix is in `post-hotfix-deployed/` and is byte-identical to the repo working tree.
Note: before this hotfix, the live `ebay-refresh-token` v58 did not have the `sell.analytics.readonly` scope fallback that was committed in `d220631` (2026-12-07 8:10 PM ET). v60 now includes it. It tries analytics + marketing, then marketing, then base scopes, and only falls back when eBay rejects a scope.

### Live tests (after v60 / v65)
| Test | ebay-refresh-token | send-push-notification |
|---|---|---|
| No auth | 401 (gateway) | 401 |
| Anon key bearer | 401 | 401 |
| Forged unsigned `{"role":"service_role"}` JWT | 401 (gateway) | 401 |
| Empty `Bearer ` | 401 (gateway) | 401 |
| Signed-in non-admin user JWT | 403 | 403 |
| Legacy service-role key | 200 (`statusOnly`) | 200 (dryRun, caller `service_role`) |
| Admin user JWT | 200 (`statusOnly`); 200 (refresh, body has no token) | 200 (dryRun, caller `admin`) |
| `x-cron-secret` | 401 (gateway: no Authorization header) | 200 (dryRun, caller `cron_secret`) |
`push_notifications_log` still has 1 row, the accidental probe below. The dryRun tests wrote nothing.

### Incident during this hotfix
At 8:42 PM ET, a gateway probe (`POST` with no auth and body `{}`) hit `send-push-notification` while it was still v63 (no auth). It sent a blank push titled "KARRY KRAZE" to **all 5 active customer subscriptions**. `push_notifications_log` id `cec4b5c3-b7cb-4220-a219-b01e9fdfc474`, sent_count 5. There are 0 admin subscriptions. It cannot be recalled. The fix was deployed about 10 minutes later.

### Rotation
- **eBay:** The hole returned the short-lived eBay **access** token (about 2h). It did not return the refresh token or the client secret. Access tokens refresh themselves from the stored refresh token, so rotating the refresh token would not invalidate an access token that was already taken. Recommend **no forced rotation**. Optionally check the eBay logs or account activity for unknown API use. If Justin wants to rotate anyway: reconnect eBay from Admin → Settings (Connect eBay), which mints a new refresh token, then revoke old grants in eBay account settings if available.
- **Push:** no credential exposure. The hole allowed sending pushes, not reading secrets.