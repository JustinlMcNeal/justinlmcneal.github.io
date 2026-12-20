# KK Brain listing photo coverage — live evidence (Plan 68)

## Phase 12 — Apply + deploy (2026-12-20)

- **Migration applied:** `supabase/migrations/20270254_brain_photo_coverage.sql` applied via `node scripts/supabase/brain-exec-sql.mjs` (never `supabase db push`).
- **SQL selftest:** `PASS` (`scripts/supabase/brain-photo-coverage-selftest.sql` rolled back with `brain_photo_coverage_selftest_passed`).
- **Health check & RLS audit:**
  - All 3 tables exist (`brain_photo_labels`, `brain_photo_shot_overrides`, `brain_photo_coverage`), RLS ON, `anon`/`PUBLIC` revoked (`anon_any: false`), `authenticated` `DELETE` denied.
  - `brain_photo_coverage` passed `brain-exec-sql.mjs --audit-rls brain_photo_coverage` (`RLS_AUDIT_PASSED`, anon REST probe HTTP 401, non-admin authenticated SELECT 0 rows).
  - `brain_settings`: `acts_enabled = true`, `act_type_enabled.photo_coverage_ebay = false`, `daily_caps.photo_coverage = 10`.
- **Edge functions deployed (clean worktree, `--no-verify-jwt`, 99 ACTIVE total — count unchanged):**
  - `f5f1185c-0af6-44af-993f-71c9e4253ef5 | brain-ebay-pulse                       | brain-ebay-pulse                       | ACTIVE | 74      | 2026-12-20 19:35:56`
  - `cd227df1-662e-4e21-9d19-1b0c2f30b0e1 | brain-safe-act                         | brain-safe-act                         | ACTIVE | 63      | 2026-12-20 19:34:54`
- **Unauthenticated probes:** `coverage_upload` -> HTTP 401, `coverage_add` -> HTTP 401, `photo_coverage_check` -> HTTP 401.
- **Live marketplace writes:** 0. Flag `photo_coverage_ebay` remains `false`.
