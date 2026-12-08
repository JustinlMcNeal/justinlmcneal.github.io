# KK Brain — Postgres password rotation checklist

Plan [09-trust-and-seatbelts](README.md) phase 5. Repo-grounded steps for rotating the Supabase Postgres (database) password for project `yxdzvzscufkvewecvagq`.

**Plan close does not wait on rotation.** This is a checklist for Justin to run whenever he chooses; phases 9–14 never rotate the password.

**No secrets here.** Blanks (`________`) only. Never paste a password into this file, chat, a commit, or a plan doc.

## What uses the DB password (and what does not)

| Uses the DB password | Does **not** use it (zero downtime on rotation) |
|---|---|
| Local Node scripts via `scripts/supabase/dbConnect.mjs` (`brain-exec-sql.mjs`, `brain-backup-restore-drill.mjs`, other `scripts/supabase/*.mjs` runners) | Edge Functions (`brain-ebay-pulse`, `brain-safe-act`, all others) — they use `SUPABASE_SERVICE_ROLE_KEY` over HTTPS |
| Supabase CLI linked commands (`npx supabase link`, `npx supabase db query --linked`) | `pg_cron` jobs (`brain-notifications-build-7am-et`, `brain-pulse-heartbeat-8am-et`) — they run inside Postgres and call Edge Functions with the cron secret / service key |
| Any SQL client (psql, DBeaver) Justin uses directly | Storefront (`justinlmcneal.github.io`) and admin pages — they use the anon key + user JWT |

So rotating the DB password only affects local tooling until `.env` is updated. Storefront and Brain crons keep running.

## Connection facts (from `scripts/supabase/dbConnect.mjs`)

- Pooler (Supavisor, session mode): `aws-0-us-west-2.pooler.supabase.com:5432` (West US / Oregon — **not** us-east-1).
- User: `postgres.yxdzvzscufkvewecvagq`, database `postgres`, SSL on.
- Direct host `db.yxdzvzscufkvewecvagq.supabase.co` is IPv6-only and often times out on Windows — use the pooler.
- `dbConnect.mjs` resolves the connection in this order: `SUPABASE_DB_URL` → `SUPABASE_DB_PASSWORD` → `PGPASSWORD`.

## Steps

1. **Pick a quiet time** — outside 7:00–8:15 AM ET (pulse build + heartbeat), and not mid-phase on any Active plan.
2. **Generate the new password** in a password manager (long, random). Prefer letters + digits to avoid URL-encoding issues.
3. **Supabase Dashboard** → project `yxdzvzscufkvewecvagq` → **Project Settings → Database → Database password → Reset database password** → paste the new password → save. (Old password stops working for new connections right away.)
4. **Update local env** in the repo root (both files are git-ignored; never print or commit them):
   - `.env` and/or `.env.local`: `SUPABASE_DB_PASSWORD=________`
   - If set, `PGPASSWORD=________`
   - If set, `SUPABASE_DB_URL=postgresql://postgres.yxdzvzscufkvewecvagq:________@aws-0-us-west-2.pooler.supabase.com:5432/postgres`
   - **URL-encoding note:** inside `SUPABASE_DB_URL` the password must be percent-encoded (e.g. `@` → `%40`, `#` → `%23`, `/` → `%2F`, `:` → `%3A`). `SUPABASE_DB_PASSWORD` / `PGPASSWORD` take the raw password — `dbConnect.mjs` encodes it.
5. **Re-link the CLI:** `npx supabase link --project-ref yxdzvzscufkvewecvagq` (enter the new password when prompted; do not pass it on the command line where shell history keeps it).
6. **Verify (read-only):**
   - `node scripts/supabase/brain-exec-sql.mjs --query "select now()"` → returns a timestamp.
   - `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-settings-check.sql --split` → runs clean.
7. **Check nothing else broke:** next morning, confirm the 7 AM ET pulse bell arrived and the 8 AM heartbeat raised no `health` bell (or run `check_3` in `brain-settings-check.sql`).
8. **Other machines / CI:** update any other place that stores the DB password (other PCs' `.env`, GitHub Actions secrets if any use it): ________.
9. **Log it** (date only, no secret) in [EVIDENCE.md](EVIDENCE.md) once that file exists: rotated on ________ by ________.

## If something fails

- `password authentication failed` → `.env` still has the old value, or `SUPABASE_DB_URL` is not URL-encoded. `SUPABASE_DB_URL` wins over `SUPABASE_DB_PASSWORD` — fix or remove it.
- `ETIMEDOUT` → you are on the IPv6 direct host; use the pooler host above.
- `Tenant or user not found` → wrong pooler region or username format (must be `postgres.<project-ref>`).
- Edge Functions or crons failing right after rotation is **not** caused by the DB password — check `SUPABASE_SERVICE_ROLE_KEY` / cron secret instead.
