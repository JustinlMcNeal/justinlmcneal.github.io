# KK Brain — web-app notifications

**Status:** Done (2026-12-06). Phases 1-6 Done. First 7:00 AM ET cron run verified and Justin confirmed the signed-in admin bell check (Microsoft Edge). Evidence: [`EVIDENCE.md`](EVIDENCE.md). Owner authorized the docs-only commit and push 2026-12-06 (~10:08 AM ET).

**Auto-chain:** on
**Gated phases:** none

Auto-chain: `scripts/kk-crew-dispatch/next.ps1` sends each eligible phase as its own job.

Live steps (owner-authorized 2026-12-05 for this plan only): Auto (Cursor) applies migrations, deploys the edge function, and schedules the cron on project `yxdzvzscufkvewecvagq`. Workers write code and SQL files; they do not apply or deploy. Still off limits: email, eBay/marketplace writes, spend.

- `brain-ebay-pulse` with `mode:"store"` **deployed 2026-12-05** (`--no-verify-jwt`, cron-secret or admin auth).
- pg_cron job `brain-notifications-build-7am-et` **scheduled live 2026-12-05** (jobid 109, `0 11,12 * * *` with a 7 AM America/New_York guard; secret substituted at apply time from local `.env`, not in git).
- **Verified live (2026-12-05, ~10:50 PM ET):** one `dry_run` call using the job's own server-side secret returned HTTP 200, `existing_check: ok`, 16 rows for `2026-12-05`, `already_stored: []`. Nothing written.
- **First real 7:00 AM ET run verified (2026-12-06):** job 109 `succeeded` at 7:00:00 AM ET; HTTP 200 wrote 12 rows for `2026-12-06`. Justin confirmed the signed-in bell check at 10:00 AM ET. Details in [`EVIDENCE.md`](EVIDENCE.md) and under Phase 4 live verification below.
- Known behavior: dedupe is per day (`<date>:<item id>`), so a dismissed item that is still true tomorrow comes back as a new row. Revisit if it gets noisy.
- Migration `20261116_brain_notifications.sql` **applied live 2026-12-05** (table, RLS on, 3 policies, `authenticated` SELECT/UPDATE only, no anon/public grants).

Why: eBay Pulse email delivery is parked (owner decision 2026-12-05). Notifications replace email as the way Brain items reach Justin.

## Interview answers (2026-12-05)

| Question | Answer |
|---|---|
| Surface | **Admin site bell/badge**: shown when Justin opens admin. No browser push or phone app in v1. |
| Sources | **eBay Pulse items only** for v1. Not returns digest or Amazon alerts yet. |
| Cadence | **Once a day** at a set time (Eastern), like the old email plan. |
| Daily time | **7:00 AM ET** (items are ready by then). |
| Empty day | **Nothing shown**: no badge, no all-clear line. |
| Build | **Scheduled job each morning**, stored, then shown in the bell. Not built on open. |
| Clear | An item leaves the bell **when dismissed or acted on**. No auto-clear. |

## Decisions (2026-12-05)

| Question | Decision |
|---|---|
| Who sees them | **Justin only.** No admin roles in v1. |
| Where data lives | **New table** `brain_notifications`: one row per item per day, with a dedupe key, `dismissed_at`, `acted_at`. Pulse output is stored there by the daily job, not re-read from email. |
| What runs the 7:00 AM build | **pg_cron** calls `brain-ebay-pulse` with `x-cron-secret` (same pattern as `amazon-sync-listings-cron`). `CRON_SECRET` already exists on the project. |

## Open questions

None for v1. Phases are in [`PHASES.md`](PHASES.md).

## Phase 1 findings (2026-12-05)

Docs only. No tables created, nothing deployed, no email, no eBay writes.

### Schema check: `brain_notifications`

- **Not in the repo.** `git grep brain_notifications` outside `docs/plans/` finds nothing. None of the 219 files in `supabase/migrations/` create it.
- **No similar table to reuse.** The only notification-style table in migrations is `push_notifications_log` (`20260315_pwa_push.sql`), which is the PWA push send log for customers. It doesn't fit: it has no dedupe key, `dismissed_at` or `acted_at`. No `brain_*`, `*alert*` or `*inbox*` tables exist.
- **`brain-ebay-pulse` stores nothing.** `supabase/functions/brain-ebay-pulse/index.ts` (127 lines) has no `.from(` insert or upsert. It builds items and sends (or skips) the Pulse email. Phase 3 has to add the write path.
- **Live DB not checked.** This run had no Supabase access, so the check covers the repo only. Before phase 2 applies anything, run `select to_regclass('public.brain_notifications');` on live and expect `null`. Use `create table if not exists` anyway.

### Where the bell goes

- **One shared header covers every admin page.** `page_inserts/admin-nav.html` (black sticky `<nav>`) is fetched into `#kkAdminNavMount` by `initAdminNav()` in `js/shared/adminNav.js`. 25 admin pages have the mount. Only `login.html`, `reset.html` and `auth-callback.html` don't, which is correct because they come before auth.
- **Desktop:** in the right-hand links `div` (`hidden md:flex items-center gap-4`), put the bell just before the `<span class="text-white/20">|</span>` divider that sits ahead of `#btnAdminLogout`.
- **Mobile:** the links are hidden behind `#adminMenuToggle`, so the bell has to sit outside the dropdown. Put it next to the hamburger button (a small wrapper around the bell and the toggle) so the badge shows without opening the menu.
- **Wiring:** add a `wireBell()` call in `initAdminNav()` after `wireLogout()`. It should use the existing `getSupabaseClient()` import and query today's undismissed, unacted rows. When there are 0 rows, hide the badge (empty day shows nothing, per the decision above). Styling is Tailwind utility classes like the rest of the nav. `.kk-admin-header` in `css/pages/admin/admin.css` is legacy and no page uses it, so don't build on it.
- **Note:** `js/admin/lineItemsOrders/index.js` reads `#kkAdminNavMount` itself (line 49). Check that page during phase 5.

## Phase 2: migration (2026-12-05)

- File: supabase/migrations/20261116_brain_notifications.sql. Creates public.brain_notifications with create table if not exists, unique dedupe_key, and a partial index on created_for_date for open rows (not dismissed, not acted).
- RLS matches recent admin tables (20261115_parcel_plan_items.sql, 20261113_ebay_promoted_listings_mvp.sql): uthenticated gets SELECT and UPDATE only, gated by COALESCE(public.is_admin(), false); service_role writes; non/PUBLIC revoked. No admin insert or delete.
- **Applying the migration is owner-run.** Justin applies it to live after review (first check select to_regclass('public.brain_notifications'); returns 
ull). Phase 3 code can be written before that; phase 4 waits for apply + deploy.

## Phase 3: daily build function (2026-12-05)

- `brain-ebay-pulse` now takes `mode:"store"` (same auth as before: admin JWT or `x-cron-secret`). It builds the Pulse package and upserts into `brain_notifications` with `dedupe_key = <created_for_date>:<item.id>`, where `created_for_date` is today in America/New_York.
- `dry_run:true` with `mode:"store"` returns the rows it would write (plus a read-only check of keys already stored) and writes nothing.
- Info-only items are skipped. Exception: the revive cap's `revive-more` line is kept, but only when revive items are stored (PHASES: cap at 5 + "more" line). A day with nothing actionable writes nothing.
- Re-runs add no duplicates: the upsert uses `ON CONFLICT (dedupe_key) DO NOTHING`, so it also never resets `dismissed_at`/`acted_at`. Duplicate item ids in one run collapse to one row.
- Do-not-list is still enforced in the sensors. Email send code is untouched and parked (`mode:"send"` behaves as before).
- Row builder lives in `_shared/brainPulseUtils.ts` (`buildNotificationRows`, `easternDateKey`).
- Checks: `deno check` and `deno lint` pass. A local run of the row builder on sample items gave the expected keys, the same keys on re-run, and 0 rows for empty and info-only days. No live call: the function isn't deployed and the table isn't applied yet.
- **Owner-run before phase 4:** apply `20261116_brain_notifications.sql`, deploy `brain-ebay-pulse`, then try `{"mode":"store","dry_run":true}` as admin.

## Constraints (from the brain plan)

- Propose-first: notifications never trigger writes to eBay.
- Do-not-list SKUs stay out (`products.ebay_do_not_list`).
- Revive capped at 5 items plus a "more" line (Pulse sensor cap).
- Parked Pulse email must not be re-enabled from this plan.

## Phase 4: 7:00 AM ET cron (2026-12-05)

SQL and script are in the repo. **Not scheduled yet.** Auto applies it live after `brain-ebay-pulse` (with `mode:"store"`) is deployed.

- SQL template: `scripts/supabase/brain-notifications-cron.sql`. Job `brain-notifications-build-7am-et` POSTs `{"mode":"store"}` to `brain-ebay-pulse` with `x-cron-secret`. The function has `verify_jwt = false` and accepts the cron secret, so no service-role key goes in the job.
- Secret: the template has only the placeholder `__CRON_SECRET__`. `scripts/supabase/schedule-brain-notifications-cron.mjs` fills it in from `CRON_SECRET` in `.env` / `.env.local`, the same way `restore-pg-cron-jobs.mjs` and `schedule-sale-channel-sync-cron.mjs` do, and applies it with `supabase db query --linked`. `--print` shows the SQL with the secret redacted and applies nothing.
- DST: pg_cron runs in UTC, so the schedule is `0 11,12 * * *`. A `WHERE extract(hour FROM now() AT TIME ZONE 'America/New_York') = 7` guard lets only one of those two calls through each day: 11:00 UTC in EDT, 12:00 UTC in EST.
- Re-run safe: the script unschedules and recreates the job by name, and the function's upsert never duplicates rows or resets dismissed/acted.
- Note: `restore-pg-cron-jobs.mjs` doesn't include this job. After an emergency cron restore, run the schedule script again.

### How to verify one run (Auto, after deploy + schedule)

1. Optional pre-check as admin: `{"mode":"store","dry_run":true}` returns `ok:true` and `existing_check:"ok"`.
2. Confirm the job exists: `select jobid, jobname, schedule, active from cron.job where jobname = 'brain-notifications-build-7am-et';` should return one active row.
3. After the next 7:00 AM ET run: `select status, return_message, start_time from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'brain-notifications-build-7am-et') order by start_time desc limit 2;` should show both the 11:00 and 12:00 UTC runs as `succeeded`. One of them is a no-op because of the hour guard.
4. HTTP result: `select status_code, left(content::text, 300), created from net._http_response order by created desc limit 5;` should include a 200 with `"mode":"store"` and either `written` or `skipped:"not_actionable"`.
5. Rows: `select created_for_date, count(*) from public.brain_notifications group by 1 order by 1 desc limit 3;` should show today's date if the day was actionable. An empty day correctly writes nothing.
6. Log the run (date, status code, written count) under "Phase 4 live verification" here.

### Phase 4 live verification

First real run, 2026-12-06 (America/New_York), read-only check of live project `yxdzvzscufkvewecvagq`:

- Job 109 `brain-notifications-build-7am-et` active, schedule `0 11,12 * * *`.
- 6:00:00 AM ET (11:00 UTC): `succeeded`, return `0 rows` (EST hour-guard no-op).
- 7:00:00 AM ET (12:00 UTC): `succeeded`, return `1 row`.
- HTTP 200 (`net._http_response` id 72268): `mode:"store"`, `dry_run:false`, `created_for_date:"2026-12-06"`, `row_count` 12, `written` 12, `skipped_existing` 0.
- 12 `brain_notifications` rows created 7:00:09 AM ET for 2026-12-06. Full SKU/kind list and the signed-in bell confirmation are in [`EVIDENCE.md`](EVIDENCE.md).

## Phase 5: admin bell UI (2026-12-05)

Code only. Committed as `3f2089c` on local main (not pushed at time of phase 6). Nothing deployed, no eBay calls, nothing sent.

- **Markup** (`page_inserts/admin-nav.html`): bell button `#adminBellBtn` with badge `#adminBellBadge` in the desktop links, just before the divider ahead of Logout. On mobile, `#adminBellBtnMobile` / `#adminBellBadgeMobile` sit next to the hamburger in a small `md:hidden` wrapper, so the badge shows without opening the menu. One shared dropdown `#adminBellPanel` (absolute under the sticky nav, hidden by default) holds `#adminBellList`. Tailwind utilities only.
- **Wiring** (`js/shared/adminNav.js`): `wireBell()` runs in `initAdminNav()` right after `wireLogout()`. It selects today's rows (`created_for_date` = today in America/New_York, `dismissed_at` and `acted_at` null, max 50) via `getSupabaseClient()`. Badge is hidden at 0 (shows `9+` above 9). Text is HTML-escaped.
- **Dismiss** sets `dismissed_at`. **Act** sets `acted_at`, then opens the item's admin page: `payload.url` if it's a same-site path, otherwise by theme (stock_sync → Inventory, eBay themes → eBay Listings, support → Orders, else Admin home). No other writes.
- **Fails quietly:** if there's no client, the table is missing, RLS denies, or the user isn't signed in, the bell hides itself and logs at debug level only.
- **lineItemsOrders:** it measures `#kkAdminNavMount` height for the sticky toolbar. The panel is absolutely positioned and hidden, and the desktop bell is 28px tall (shorter than the 36px mobile toggle row), so nav height is unchanged. Nothing else references the nav's internals.
- **Checks:** `node --check js/shared/adminNav.js` passes; markup IDs are unique and tags balance. **Live bell check (Justin, 2026-12-06, 10:00 AM ET, Microsoft Edge, signed in as admin):** badge showed today's items; Dismiss and Act worked; clicks persisted on reload.
