# KK Brain activity log — evidence

## Phase 5 — Apply view (2026-12-14)

- **Backup:** `v_brain_activity` did not exist before apply (`to_regclass` → 42P01). Nothing to back up; note at `backups/brain-56/pre-apply-v_brain_activity.txt`.
- **Apply:** `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270242_v_brain_activity.sql` → APPLIED, exit 0. No `supabase db push`.
- **Schema cache:** `NOTIFY pgrst, 'reload schema'` so PostgREST sees the view.
- **Grant audit** (`--audit-rls brain_decisions --views v_brain_activity`), all OK:
  - `reloptions = security_invoker=true`
  - anon / PUBLIC denied; authenticated SELECT only (INSERT / UPDATE / DELETE false)
  - non-admin authenticated SELECT → 0 rows
  - REST anon probe `v_brain_activity` → HTTP 401
- **Admin SELECT** (role `authenticated`, JWT `app_metadata.is_admin = true`, rolled back): 554 rows, 8 departments, 0 null departments.
- **By kind:** proposal 276, approval 151, write 63, experiment 50, revive 13, offer 1. Needs attention 61; `is_test` 152 (hidden by default in UI).
- Departments seen: Advisor, Inventory/Parcel, Listings, Marketing, Merch/Pricing, Pulse/Analytics, Smojo, Support.

## Early Activity push (2026-12-14, pre-amend phase 6 job)

- **Checks before push (temp worktree off origin/main):** node --check activity.js / activityCopy.js / tabs.js / index.js all exit 0; 56-brain-activity-log-selftest exit 0; 56-brain-activity-log-ui-selftest ok (31 checks: Activity default, five retired hashes redirect to #activity, kept tabs route, offline mount with filters / paging / empty + error cards).
- **Desktop + 390px:** offline mount pass via the UI selftest; tab bar keeps the existing wrapping brain-tabs nav (Activity, Crew, Scores, Gate, Usage, Chat, Support, Site, Market). A live eyeball on the phone after the Pages deploy is left to Justin (needs admin sign-in).
- **Scoped push:** migration, activityCopy.js, activity.js, tabs.js, index.js, brain.html (plan 56 tab and panel lines only; other uncommitted crew layout edits left local), both selftests, plan 56 docs, three indexes. No force.
- **Note:** the plan was amended mid-run (Tools tab inserted as phase 6, push + close moved to 7). Activity files are on main (7561042); Status reset to Active, phase 6 reset to Not started. Phase 7 still pushes the Tools relocate files and closes.
