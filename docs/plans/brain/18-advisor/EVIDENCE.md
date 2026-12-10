# KK Brain Advisor — evidence

## Phase 6 — Apply digest table (2026-12-09)

Applied by Smojo under owner standing go (Auto-run-gated: on).

- `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270205_brain_advisor_digests.sql` -> `APPLIED: supabase/migrations/20270205_brain_advisor_digests.sql (rows=0)`
- First `--audit-rls brain_advisor_digests` run failed only the REST anon probe (HTTP 404 PGRST205: PostgREST schema cache had not picked up the new table yet). Ran `NOTIFY pgrst, 'reload schema'` and re-ran the audit.
- `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_advisor_digests`:

```text
OK:   table public.brain_advisor_digests has RLS enabled
OK:   table public.brain_advisor_digests policies: brain_advisor_digests_admin_select(SELECT), brain_advisor_digests_service_role_all(ALL)
OK:   public.brain_advisor_digests grants: anon/PUBLIC denied, authenticated SELECT-only
OK:   non-admin authenticated SELECT on public.brain_advisor_digests returned 0 rows
OK:   REST anon probe public.brain_advisor_digests -> HTTP 401 (denied)
RLS_AUDIT_PASSED
```

- Grants (information_schema.role_table_grants): authenticated = SELECT; postgres and service_role = all. **anon: no grant.**
- No digest inserted, no function deployed, Pulse not invoked, no cron scheduled.


## Phase 7 - Publish one digest (2026-12-09)

Run by Smojo under owner standing go (Auto-run-gated: on).

- `node scripts/supabase/brain-exec-sql.mjs --query "select usage_week_pct from public.brain_settings where id = 1"` -> `26.20` (entered 2026-12-08). Under 70, heavy allowed.
- Packet (`node scripts/brain/18-advisor-p7-gather.mjs`, read-only, `loadAdvisorInputs`): quiet_week = false; 71 non-test decisions in 7 days, 1 score mover (KK-0067 +21.39), 6 experiments closed / 4 open, 30-day Orders profit $11.18 over 9 counted orders, no gate cleared.
- `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-advisor-publish.sql` -> `APPLIED`.
- Rows (is_test):
  - `brain_decisions` `b12cdd00-3f96-4e8e-9270-493e00ab029b` (status proposed, lever advisor, usage_class heavy, is_test true)
  - `brain_advisor_digests` `c1a833de-23ae-4b13-965c-d8e21614f40e` (week_start 2026-12-07, status published)
  - `brain_notifications` `28195b26-2c0d-4c98-b40b-c1d01a52ef6b` (theme advisor, dedupe_key `test:advisor:2026-12-07`, payload.is_test true, decision_id set)
- No push or email sent by this step, no gate/setting change, no marketplace call, no DELETE, no deploy, no Pulse, no cron.
