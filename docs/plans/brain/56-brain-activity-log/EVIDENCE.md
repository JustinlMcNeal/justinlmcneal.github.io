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

## Phase 12 — Push UI + close (2026-12-14)

- **Checks (temp worktree off origin/main):** node --check activity.js / activityCopy.js / activityThumbs.js / tabs.js / index.js / marketIntel.js all exit 0; 56-brain-activity-log-selftest exit 0 (copy map, plain-English Best Offer / price / ads diffs, SKU URL builder, hold titles, which rows get Approve/Deny, image thumbs); 56-brain-activity-log-ui-selftest ok (32 checks).
- **Desktop + 390px:** offline mount pass via the UI selftest: Activity default, retired hashes to #activity, #sourcing / #policy to #tools, Tools tab holds Find supplier alts + Policy notice, plain-English expand, linked SKU when ids exist, inline Approve/Deny only on confirmable proposals (no Approve on bundle holds), photo thumbs stack when https URLs exist. Live phone eyeball after the Pages deploy is left to Justin (needs admin sign-in).
- **Scoped push:** activity.js, activityCopy.js, activityThumbs.js, tabs.js, index.js, marketIntel.js (Tools chrome-hide removed), brain.html (Tools tab button + #tools panel only; uncommitted crew layout CSS left local), both selftests, plan 56 docs, three indexes (plan 56 row only). Migration already on main, unchanged. No force.
- **Close:** README + three indexes Done (2026-12-14), Auto-chain off.

## Phase 14 — Soft-refresh push + close (2026-12-14)

- **Checks (temp worktree off origin/main):** node --check activity.js / crewMobile.js / brainSoftRefresh.js / index.js / activityCopy.js exit 0; 56-soft-refresh-selftest ok; 56-brain-activity-log-selftest exit 0; 56-brain-activity-log-ui-selftest ok (32 checks).
- **30s soft-refresh verified, no AI:** Activity page 1 and Crew needs-me + scoreboard re-read Supabase every 30s via brainSoftRefresh.js only while that tab panel is shown and the browser tab is visible; paused when hidden, after Load more, mid Approve, or while typing a filter. No Grok / AI / dispatch calls, no page reload.
- **Scoped push:** brainSoftRefresh.js (new), soft-refresh selftest (new), phase 13 hunks only applied onto main's activity.js (keeps the no-choice chips already on main) and crewMobile.js (uncommitted crew automations catalog and layout left local), plan 56 docs, three indexes (plan 56 row only). No force.
- **Close:** README + three indexes Done (2026-12-14), Auto-chain off.
