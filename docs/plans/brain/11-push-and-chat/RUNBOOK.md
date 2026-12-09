# KK Brain push and chat - runbook

_Plan 11 phase 13 (2026-12-08, Smojo). Docs only: no push sent, nothing deployed. Matches README locks, `EVIDENCE.md`, and `EMAIL-DECISION.md`._

## Current state (from EVIDENCE.md phase 11)

- Admin Web Push is live: 1 active admin device (registered 2026-12-08 6:12 PM ET), smoke push `sent = 1`.
- `brain_settings.email_fallback = false` (Pulse email retired as primary delivery).
- Chat is live as `mode:"chat"` on `brain-ebay-pulse` (no separate function).

## Themes that can push

Table `public.brain_push_prefs` (one row per theme, all seeded `enabled = true`):

`stock_sync`, `multi_buy`, `listing_health`, `ads`, `soft_profit`, `revive`, `velocity`, `support`, `health`, `experiment` (Plan 07 experiments).

- Authenticated users can only SELECT (admins see rows). Nobody writes from the browser; writes go through `send-push-notification` `mode:"prefs"`, which upserts as service_role after checking the caller is an admin.
- Prefs unreadable -> themed push is skipped (`skipped:"prefs_unavailable"`), never sent blind (fail-closed).

## Digest rule (what actually pushes)

- Only a successful, non-dry-run Pulse **`mode:"store"`** run can push.
- It takes only rows the upsert actually wrote this run (returned `dedupe_key`s) with `severity = 'action'`. `info` and `warn` never push. Re-runs that write nothing new push nothing.
- Rows whose theme is disabled are dropped. If any survive: **one** digest push per store run, `target:"admin"`, `tag = brain-action-<created_for_date>` (same-day pushes replace each other on the device), tap opens `/pages/admin/brain.html#today`.
- Sent with `x-cron-secret` (never logged). Push failure shows up as `push_error` in the store JSON and never fails the store.
- Chat bells are `warn`, so chat never triggers a push.

## Turn a theme off / on

- Easiest: Brain page -> **Usage** tab -> push prefs section -> flip the theme toggle (calls `mode:"prefs"` as signed-in admin).
- API form (admin JWT): POST `send-push-notification` `{ "mode":"prefs", "theme":"ads", "enabled": false }`.
- All themes in a digest disabled -> `skipped:"theme_disabled"`, nothing sent.
- To stop all Brain pushes, turn every theme off. Stripe order pushes are separate (no theme) and are not affected.

## Add or re-register a device

- Brain -> Usage -> "This device" card -> **Register this device** and allow notifications (`mode:"register_admin_device"`, admin JWT only, never sends a push). Status check uses `mode:"admin_device_status"`.
- iPhone: push works only from the home-screen app (Share -> Add to Home Screen, open Brain from that icon, then Register).
- No admin device = digest sends to 0 devices (`sent: 0`). If that happens, turn email back on (below).

## Chat and the heavy pause

- Brain -> **Chat** tab (`#chat`). Admin JWT only; cron and service-key callers get `chat_requires_admin_jwt` (403).
- Chat is **heavy** usage class. It runs only when the governor allows heavy work: `brain_settings.usage_week_pct` must be set, fresh, and under 70. If it is null, stale, or >= 70, chat returns `usage_heavy_paused` with **zero writes** and tells you to update usage in the Usage tab.
- Chat runs before Pulse sensors (no scraping per question), reads an allowlisted Brain column set (no order/customer/buyer/reviewer data), and can write at most one `proposed` decision (`actor:"chat"`) plus one linked `warn` bell. It never acts on a marketplace and never calls ai-generate.

## What `email_fallback` means now

- Column `brain_settings.email_fallback` (default `true`, now `false`).
- It gates **Pulse `mode:"send"` only**: when `false`, `send` skips `sendPulseEmail` (Resend). It does not affect the store digest push.
- If the column can't be read, Pulse treats it as `true` (email stays on, fail toward delivery).
- `sendPulseEmail` is still in `_shared/brainPulseUtils.ts`; nothing was deleted.

## Re-enable email

- Brain -> Usage -> push prefs -> email fallback toggle **on**, or
- `brain-safe-act` `settings_update` with `{ "email_fallback": true }` (decision is logged before the write).
- No deploy needed. Then Pulse `mode:"send"` (+ `confirm:true`) emails again per `../02-ebay-pulse/EMAIL-PATH.md`.
- Do this whenever push breaks: no admin device, repeated `push_error`, or `sent: 0`.

## Who may call `send-push-notification`

Everyone else gets 401/403 (unauthenticated and forged unsigned `service_role` JWTs both proved `401` in phase 10).

1. **Real service-role key** (constant-time compare) - `stripe-webhook` order push (`target:"admin"`, no theme) and local scripts.
2. **Cron secret** (`x-cron-secret` or Bearer) - `brain-ebay-pulse` digest. Target is forced to `admin`.
3. **Admin JWT** (signed-in user with `is_admin`) - Brain page prefs, device register/status, admin settings page.

Plus: any call carrying `theme`/`themes` is forced to `target:"admin"` (customers/all ignored). Customer `upsert_subscription`/`unsubscribe` modes use only the anon key, touch only the caller's own endpoint, never set `is_admin`, and never send a push.

## Troubleshooting quick list

| Symptom | Check |
|---|---|
| No phone push after Pulse store | Store JSON `push_error` / `skipped`; any new `action` rows written?; theme enabled?; device registered (Usage -> This device)? |
| `skipped:"prefs_unavailable"` | `brain_push_prefs` readable? Run `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-push-check.sql` |
| Chat says paused | Update weekly usage in the Usage tab (must be < 70) |
| Need email back | Re-enable email (above) |
| Roll back the table | `scripts/supabase/brain-push-rollback.sql` - last resort, drops prefs and `email_fallback` |
