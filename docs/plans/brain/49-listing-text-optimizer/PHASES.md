# KK Brain title and listing text optimizer — phases

**One phase per job.** Auto-chain on. `**Auto-run-gated:** on` (owner approval t179u, 2026-12-13). Gated phases **6, 7, 8**. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `A` | SQL files beside the pure rules (disjoint files) |
| `solo` | Shared `brain-safe-act` / `brain-ebay-pulse`, live gates, and close |

## Waves

| Wave | Phases | Why |
|---|---|---|
| Wave 1 | Phase 1 | Dependency gate and findings |
| Wave 2 | Phases 2, 3 | Disjoint files: migration/SQL and pure rules |
| Wave 3 | Phase 4 | Draft, guards, auto write and restore in `brain-safe-act` |
| Wave 4 | Phase 5 | Nightly mode, cron, catalog, runbook |
| Wave 5 | Phases 6, 7, 8 | Apply, deploy and schedule; live smoke and arm; push and close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Done (2026-12-13) | - | solo | Plans 07, 09, 14 Done; required files exist. Confirm README, indexes and roadmap Active, Auto-chain on, Auto-run-gated on. Record findings: function count, `20270234*` free, flags and caps, eligible single-SKU count, group count, experiment rows, comps/traffic tables absent, model path, cron list, Active plans elsewhere. | Findings in README; indexes Active; phase 1 Done | Apply SQL; deploy; write a listing |
| 2 | Schema + SQL checks | Done (2026-12-13) | 1 | A | Write `supabase/migrations/20270234_listing_text_optimizer.sql` (`NOT APPLIED`): `brain_listing_text_champions` and `brain_listing_text_trials` per README with RLS (admin SELECT via `is_admin()`, service role ALL, anon revoked); seed `ebay_listing_text_auto` false and cap 3 without changing other flags. Write `scripts/supabase/brain-listing-text-optimizer-selftest.sql` (rolled back, checks tables, anon denial, flag and cap, ends `RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_passed'`), `...-check.sql` (SELECT-only), `...-rollback.sql`. | Files exist; header `NOT APPLIED`; check has no writes; phase 2 Done | Apply SQL; add an Edge function |
| 3 | Pure rules | Done (2026-12-13) | 1 | A | Add `supabase/functions/_shared/listingTextOptimizeCore.ts` and `scripts/brain/49-listing-text-optimizer-selftest.mjs`: eligibility, 14-day churn limit, `edited_elsewhere`, ranking, 3-write cap, lever choice, fingerprint normalize, lost-fingerprint refusal, title trim to 80, IP/VeRO matcher (reuse `matchIpRisk` terms), stuffing, promotional claims, contact info, accuracy check, champion and challenger rules, 14-day rest, retry backoff, health keys. No Deno, `node:` or network imports. | Selftest exits 0 and covers IP, stuffing, accuracy, churn and champion cases; phase 3 Done | Call eBay or a model |
| 4 | Draft, guards, auto write, restore | Done (2026-12-13) | 2, 3 | solo | Add `supabase/functions/_shared/listingTextOptimize.ts` (brief builder and model draft through the existing OpenAI path, usage gate). Add `brain-safe-act` mode `listing_auto` (cron secret or service role; 401 otherwise): guards, `get_item`, validate, write one field, read back, log before and after, start one title experiment, idempotent retry. Add restore on `revert`, early harm and challenger loss, and champion updates when a pipeline experiment closes. Allow the smoke with `is_test` true while the flag is false. Keep the manual path. | Selftests exit 0; syntax check passes; phase 4 Done | Deploy; write a live listing |
| 5 | Nightly mode, cron, catalog, runbook | Done (2026-12-13) | 4 | solo | Add `brain-ebay-pulse` mode `listing_text_optimize` (cron secret, `dry_run` honored): pick, draft, call `listing_auto`, at most 3 writes, health notes. Write cron SQL and schedule script for `brain-listing-text-optimize-daily` (4:00 AM ET, `x-cron-secret` placeholder, timeout 120000). Update `js/admin/brain/crewAutomations.js` (Title and listing text, plan 49). Write `docs/ops/listing-text-optimizer.md`. Confirm `supabase/SETUP_EBAY_SYNC_CRON.sql` and `SETUP_EBAY_FINANCES_CRON.sql` show the `x-cron-secret` placeholder header. | Mode and cron files exist; `node --check` passes on `crewAutomations.js`; selftests exit 0; phase 5 Done | Arm cron; deploy; push |
| 6 | Apply + deploy + schedule (GATED) | Done (2026-12-13) | 5 | solo | Auto-approved (t179u). Apply the migration; SQL selftest with `--expect-error brain_listing_text_optimizer_selftest_passed`; RLS audit on both tables; record versions; deploy `brain-safe-act` and `brain-ebay-pulse` with each function's JWT setting (`--use-api` on 502); unauthenticated `listing_auto` returns 401; function count unchanged; `dry_run` of the nightly mode writes nothing. Record in `EVIDENCE.md`. | Migration applied; selftest and RLS passed; 401 holds; dry run writes nothing; phase 6 Done | `supabase db push`; arm cron; print secrets |
| 7 | Live smoke + arm (GATED) | Done (2026-12-13) | 6 | solo | Auto-approved, including live title and description revisions. Pick one eligible non-group, non-DNL SKU. Apply one drafted title with `is_test` true, read it back, check it passes the IP/VeRO, stuffing and accuracy validation, then restore the previous text and read that back. Then set `ebay_listing_text_auto` true, schedule the cron with the `x-cron-secret` header, read `cron.job` back, and confirm crons 96, 97, 113–116 unchanged. Record in `EVIDENCE.md`. | One listing changed and restored; flag true; cron active; evidence updated; phase 7 Done | Touch a DNL or backorder SKU; leave smoke text live; print secrets |
| 8 | Push + close (GATED) | Done (2026-12-13) | 7 | solo | Auto-approved. Scoped push from a temp worktree off `origin/main`, no force: migration, SQL scripts, new shared files, `brain-safe-act/index.ts`, `brain-ebay-pulse/index.ts`, `ebay-manage-listing/index.ts` (phase 7 auth fix), selftest, cron files, `supabase/SETUP_EBAY_SYNC_CRON.sql`, `supabase/SETUP_EBAY_FINANCES_CRON.sql`, `crewAutomations.js`, runbook, plan 49 docs and three indexes. Set Status `Done (YYYY-MM-DD)` and Auto-chain off on README and the three indexes. | Pushed files named in `EVIDENCE.md` and nothing else; four Status values Done; phase 8 Done (no `-Chain`) | Push `products.html`, `listingDraft.js` or unrelated files; force push; delete uncommitted files |

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`