# KK Brain — web-app notifications

**Status:** Active. Phases 1-3 Done (2026-12-05); migration written, not applied; function code written, not deployed (both owner-run). Next: phase 5 (bell UI); phase 4 (cron) waits for owner apply + deploy.

**Auto-chain:** on
**Gated phases:** none

Auto-chain: `scripts/kk-crew-dispatch/next.ps1` sends each eligible phase as its own job.

Live steps (owner-authorized 2026-12-05 for this plan only): Auto (Cursor) applies migrations, deploys the edge function, and schedules the cron on project `yxdzvzscufkvewecvagq`. Workers write code and SQL files; they do not apply or deploy. Still off limits: email, eBay/marketplace writes, spend.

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
