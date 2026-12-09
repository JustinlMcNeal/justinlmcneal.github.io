# KK Brain push and chat - evidence

## Phase 10 - Apply + deploy + 401 (2026-12-08, Smojo, gated, Auto-run-gated on)

- Repo HEAD before deploy: `e0827c867a35a8d7cb0b3388161ea10f4c47c355` (working tree has uncommitted plan 09-11 edits; nothing pushed to main).
- Migration: `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261223_brain_push_prefs.sql` -> `APPLIED`.
- Self-test: `brain-push-selftest.sql --expect-error brain_push_selftest_passed` -> `PASS` (rolled back with expected message).
- RLS audit: `--audit-rls brain_push_prefs` -> first run hit stale PostgREST schema cache (REST anon probe 404 PGRST205); ran `NOTIFY pgrst, 'reload schema'`, re-ran -> `RLS_AUDIT_PASSED` (RLS on; admin SELECT + service_role ALL policies; anon/PUBLIC denied; authenticated SELECT-only; non-admin 0 rows; REST anon 401).
- Pre-deploy versions (supabase functions list, UTC): send-push-notification v65 (2026-12-08 01:58:38), brain-ebay-pulse v9 (2026-12-08 01:22:51), brain-safe-act v4 (2026-12-08 01:22:50). ACTIVE functions: 98.
- Deploys (`--project-ref yxdzvzscufkvewecvagq --no-verify-jwt`): send-push-notification -> v66, brain-ebay-pulse -> v10, brain-safe-act -> v5, all clean (only the known benign `pages/admin/amazon.html` asset WARN). ACTIVE functions after: 98 (unchanged, no new function).
- Active admin `push_subscriptions` count: **0** (active total: 5, all non-admin). Phase 11 will hit its no-sub blocker unless an admin device subscribes first.
- Auth probes (`node scripts/supabase/brain-push-auth-probe.mjs`, Stripe-shaped body with `dryRun:true`, nothing sent):
  - unauthenticated POST -> `401 {"ok":false,"error":"unauthorized"}`
  - forged unsigned `{"role":"service_role"}` Bearer -> `401 {"ok":false,"error":"unauthorized"}`
  - real service-role, `target:"admin"`, no theme, dryRun -> `200 {"success":true,"dryRun":true,"caller":"service_role","target":"admin","total_subscriptions":0,"sent":0}`
  - `PUSH_AUTH_PROBES_PASSED`
- Not done (per Do not): no Brain push sent, `email_fallback` untouched (still default true), no `db push`, no `functions download`, no secrets printed.


## Phase 11 - Push smoke, chat smoke, email flag (2026-12-08, Smojo, gated) - BLOCKED

- Re-checked live: active admin `push_subscriptions` = **0** (active total 5, all non-admin; no admin row ever created).
- Per PROMPTS step 1: stopped. **No smoke push sent** (sent = n/a), chat smoke not run, `email_fallback` left **true** (verified live).
- Blocker: no admin device subscribed. Unblock: Justin opens `/pages/admin/brain.html` (or admin settings) on his phone/PC in Edge, allows notifications so an `is_admin = true` row lands, then re-run phase 11.
- Zero customer pushes, zero buyer email, zero writes besides this note.


## Phase 11 unblock: admin device register path (2026-12-08)
- Root cause of the phase 11 block: no working way to mark a browser as an admin push device (pwa.js skips /admin/ pages and never sets is_admin; the settings.html button is disabled; the old client PATCH ran with the anon key).
- Fix: send-push-notification modes `register_admin_device` and `admin_device_status` (admin JWT only via auth.getUser + is_admin; never send a push) + a "This device" card in Brain > Usage (push-prefs.js).
- Deployed send-push-notification v67 (2026-12-08 4:11 PM ET). Probe `node scripts/supabase/brain-push-register-probe.mjs`: no auth 401, anon-key bearer 401, service-role bearer 403 -> PASSED.
- push_subscriptions has no user_id column, so none is stored. Active admin subscriptions at deploy: 0 (5 non-admin). Phase 11 stays Blocked until the owner taps Register this device.


## Phase 11 - Push smoke, chat smoke, email flag (2026-12-08 ~6:15 PM ET, Smojo, gated, Auto-run-gated on) - DONE

- Script: `node scripts/brain/brain-push-chat-smoke.mjs --usage 26.2` -> `PUSH_CHAT_SMOKE_PASSED` (no tokens/keys/emails printed; admin JWT minted via generateLink+verifyOtp, signed out in finally).
- Active admin push_subscriptions: **1** (active total 6). Admin device registered 2026-12-08 6:12 PM ET.
- Smoke push (ONE, real service-role bearer, themes ["stock_sync"], target forced admin, tag brain-smoke-p11-1796771727561, url /pages/admin/brain.html#today): HTTP 200, **sent = 1**, failed = 0.
- Paused proof (usage_week_pct was null): chat with propose -> usage_heavy_paused, written 0; chat decisions/bells 0 -> 0 (wrote nothing).
- usage_week_pct set to 26.2 via settings_update (is_test, decision ecd30bfb-ee00-4d61-af51-2ab85270dea7) - owner's real Super-plan weekly usage at run time.
- Chat read-only smoke (admin JWT, "what needs me today?"): HTTP 200 ok, intent today, read_errors {}, written 0, reply "25 open bell item(s), 1 needing action."; chat decisions/bells unchanged.
- email_fallback: sent >= 1, so set **false** via settings_update (is_test, decision 28a5eb5b-c402-4613-9bca-77bc1b2949f1). Final live: email_fallback = false, usage_week_pct = 26.20.
- Zero customer pushes, zero buyer email, zero marketplace calls, no junk chat rows, no secrets printed, nothing pushed to main.
