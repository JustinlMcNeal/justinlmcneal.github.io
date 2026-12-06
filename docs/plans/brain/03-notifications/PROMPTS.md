# KK Brain notifications — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/notifications phase N`.
One phase per job. Auto-chained by `scripts/kk-crew-dispatch/next.ps1` (this plan is `Auto-chain: on`). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

---

## Phase 1 — Check existing schema + bell placement

```text
Do KK brain/notifications phase 1.

Read: README + PHASES phase 1.

Do: Confirm no brain_notifications table exists in the repo; find the admin header where a bell fits; record findings in this folder's README.

Exit when: findings written; phase 1 Done.
Do not: create tables; deploy; do another phase yourself.
Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 — Table + RLS migration

```text
Do KK brain/notifications phase 2.

Read: README (Decisions + Phase 1 findings) + PHASES phase 2. Look at recent files in supabase/migrations/ for naming and RLS style, and at how other admin-only tables restrict access.

Do: Write ONE new migration file in supabase/migrations/ creating public.brain_notifications with `create table if not exists`: id, dedupe_key (unique), theme, severity, sku, title, detail, propose, payload jsonb, created_for_date date, created_at, dismissed_at, acted_at. Enable RLS; admin-only select/update (match the existing admin check pattern in this repo); no public access; service role writes. Add an index on (created_for_date) where dismissed_at is null and acted_at is null.

Exit when: migration file exists and is reviewed against existing RLS patterns; phase 2 Done.
Also: before the chain step, note in this folder's README that applying the migration is owner-run.
Do not: apply the migration to the live database; deploy; touch other tables; do another phase yourself.
Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Daily build function

```text
Do KK brain/notifications phase 3.

Read: README + PHASES phase 3 + supabase/functions/brain-ebay-pulse/index.ts + supabase/functions/_shared/brainPulseSensors.ts + brainPulseUtils.ts + the phase 2 migration.

Do: Add a write path so a `mode:"store"` call (admin or x-cron-secret auth, same as today) builds the Pulse package and upserts rows into brain_notifications with dedupe_key = `${created_for_date}:${item.id}`. Skip info-only items. Empty or non-actionable day writes nothing. Respect do-not-list (already enforced in sensors). Keep email send code untouched and parked. Add a `dry_run` flag that returns the rows without writing.

Exit when: code written; a local type/lint check passes; dry_run path returns the rows it would write; phase 3 Done.
Do not: deploy; call live eBay; send email; apply migrations; do another phase yourself.
Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 — pg_cron schedule at 7:00 AM ET

```text
Do KK brain/notifications phase 4. SOLO. Write the SQL file only: Auto (Cursor) applies it to live after the function is deployed (owner-authorized 2026-12-05). Mark the row Done when the SQL is in the repo and documented; Auto records the live verification in the README.

Read: README + PHASES phase 4 + how existing crons are defined (supabase/migrations/*cron*, scripts/supabase/restore-pg-cron-jobs.mjs).

Do: Write the pg_cron SQL (7:00 AM America/New_York, handle DST; calls brain-ebay-pulse mode:"store" with x-cron-secret from the existing secret mechanism) into the repo as a migration/script. Do not paste secrets. Document how to verify one run.

Exit when: schedule SQL in repo and documented (how to verify one run); phase 4 Done.
Do not: apply the schedule yourself; print secrets; do another phase yourself.
Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 — Admin bell UI

```text
Do KK brain/notifications phase 5.

Read: README (Phase 1 findings for placement) + PHASES phase 5 + page_inserts/admin-nav.html + js/shared/adminNav.js + js/admin/lineItemsOrders/index.js (reads #kkAdminNavMount).

Do: Add the bell + badge to the shared admin nav (desktop in the right links div before the logout divider; mobile next to the hamburger). Add wireBell() in initAdminNav() after wireLogout(): query today's undismissed, unacted brain_notifications rows via getSupabaseClient(); hide badge at 0; list items; Dismiss sets dismissed_at; Act sets acted_at and opens the item's page (no writes elsewhere). Tailwind utilities only. Fail quietly if the table is missing.

Exit when: code written; bell renders in the nav markup; lineItemsOrders page still works; phase 5 Done.
Do not: commit or push to main; call eBay; send anything; do another phase yourself.
Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 — Close

```text
Do KK brain/notifications phase 6. SOLO.

Read: README + PHASES.

Do: Confirm phases 1-5 Done. Create EVIDENCE.md listing what exists and what is still owner-run (migration apply, function deploy, cron run). Set Status Done (date) on plan README + domain/top indexes + roadmap only if the owner-run steps are verified; otherwise set Active with the open owner steps listed.

Exit when: indexes match reality; phase 6 Done.
Do not: mark Done with unverified live steps; chain.
Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```
