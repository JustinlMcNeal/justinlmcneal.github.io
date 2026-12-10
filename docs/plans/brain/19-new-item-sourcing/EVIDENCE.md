# KK Brain new-item sourcing — evidence

## Phase 9 — Apply trial table (2026-12-09)

Applied by Smojo under owner standing go (Auto-run-gated on).

```text
> node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270206_brain_trial_candidates.sql
APPLIED: supabase/migrations/20270206_brain_trial_candidates.sql (rows=0)
```

First `--audit-rls` run failed only the REST anon probe (HTTP 404 PGRST205: PostgREST schema cache had not picked up the new table). Fixed with `NOTIFY pgrst, 'reload schema'` via `brain-exec-sql.mjs --query`, then re-ran:

```text
> node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_trial_candidates
OK:   table public.brain_trial_candidates has RLS enabled
OK:   table public.brain_trial_candidates policies: brain_trial_candidates_admin_select(SELECT), brain_trial_candidates_service_role_all(ALL)
OK:   public.brain_trial_candidates grants: anon/PUBLIC denied, authenticated SELECT-only
OK:   non-admin authenticated SELECT on public.brain_trial_candidates returned 0 rows
OK:   REST anon probe public.brain_trial_candidates -> HTTP 401 (denied)
RLS_AUDIT_PASSED
```

Grant check: `information_schema.role_table_grants` for anon/PUBLIC on `brain_trial_candidates` returned `[]` (no grant).

No candidate saved, no deploy, no Pulse invoke, no cron.


## Phase 10 — Redeploy Pulse modes (2026-12-09)

Run by Smojo under owner standing go (Auto-run-gated on). Redeploy only; no new function.

```text
> supabase functions list --project-ref yxdzvzscufkvewecvagq
before: 103 output lines (98 functions); brain-ebay-pulse v13 (2026-12-09 23:53:18 UTC)
> supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
two attempts: unexpected deploy status 502 (Supabase-side bundler); retried with --use-api:
Deployed Functions on project yxdzvzscufkvewecvagq: brain-ebay-pulse
> supabase functions list --project-ref yxdzvzscufkvewecvagq
after: 103 output lines (98 functions, unchanged); brain-ebay-pulse v14 (2026-12-10 02:03:29 UTC); no brain-sourcing
> node scripts/supabase/invoke-brain-pulse.mjs --fn brain-ebay-pulse --unauth-check
PASS: unauthenticated POST brain-ebay-pulse -> 401
```

Pre-deploy: `node scripts/brain/19-new-item-sourcing-p6-selftest.mjs` -> P6_SELFTEST_PASSED. Uncommitted pulse diff is plan 19 phase 6 trial modes only.

No preview/send/store run, no supplier call, no cron.

## Phase 11 — Dry smoke one candidate (2026-12-09, run by Justin in the admin UI)

Earlier attempts were Blocked: the CRON_SECRET invoke got 403 `trial_requires_admin`, and the `.env` service key got 401 from the function. Justin picked option A and ran the smoke by hand while signed in as admin, using the "Find supplier alts" section on `pages/admin/brain.html`: preview, then save, then reject on a fictional `is_test` item. Cron and service-key auth are refused by design for the admin-only trial modes, and the `.env` service key is the legacy JWT and does not match the deployed key.

Read-only verification (`brain-exec-sql.mjs`, ~9:20 PM ET):

- `brain_trial_candidates`: **1 row total**.
  - id `bbd286e6-90aa-4d6c-82bb-4910568ce10b`, working_name "TEST trial widget", source `baestao`, channel_fit `site`, status **rejected**, `is_test` **true**, created_at 2026-12-10 02:18:39 UTC (9:18 PM ET).
  - decision_id `6411f08b-5d03-4bbe-8412-4fe057da2bcc`.
- `brain_decisions` `6411f08b-5d03-4bbe-8412-4fe057da2bcc`: lever **supplier**, actor `trial_sourcing`, platform `site`, `is_test` true, status **dismissed**, status_note "trial candidate rejected".
  - `brain_decision_events`: (null) -> proposed at 02:18:39 UTC, then proposed -> dismissed at 02:18:49 UTC ("trial candidate rejected").
- No other trial rows. No `brain_act_log` rows and no `brain_notifications` rows in the last 90 minutes, so nothing went to a marketplace, payment or outbound call.

Exit ("Candidate and decision ids are in EVIDENCE.md; status ends rejected"): **met**.
