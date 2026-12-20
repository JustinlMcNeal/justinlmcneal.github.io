# KK Brain family listing learning - live evidence

Recorded during Phase 11 (2026-12-20, America/New_York). Authorization: owner go for phase 11 (standing infra permission 2026-12-09); README gated-run note: phase 11 is internal infra.

---

## Phase 11 - Apply + deploy (GATED)

- **Migration applied: yes.** `supabase/migrations/20270252_brain_family_listing_learning.sql` via `node scripts/supabase/brain-exec-sql.mjs --file ...` -> `APPLIED (rows=0)`, exit 0. Before: all four `brain_family_*` tables `to_regclass` null. After: `brain_family_members`, `brain_family_patterns`, `brain_family_refusals`, `brain_family_transfers` all present; members = 48. Header flipped to `STATUS: APPLIED 2026-12-20`.
- **SQL selftest, first run: FAIL.** `only 11 of 12 bad pattern rows rejected`. A rolled-back probe of each bad row found the one accepted row: `lever = 'photo'` with `photo_prior_kind` NULL. Cause: `brain_family_patterns_photo_prior_check` evaluates to NULL (not false) when `photo_prior_kind` is NULL, and a CHECK passes on NULL. All other bad rows were rejected (price/ads/best_offer levers, neutral_keep, inconclusive, not_enough_traffic, neutral_revert, frozen KK-0069 target_keep teacher, brighten, secondary_reorder, non-photo with photo kind).
- **Fix (live, internal infra):** re-added the constraint with `photo_prior_kind IS NOT NULL` on the photo branch. Live definition now: `CHECK (((lever = 'photo' AND photo_prior_kind IS NOT NULL AND photo_prior_kind = ANY (ARRAY['main_image_swap','unused_real_append'])) OR (lever <> 'photo' AND photo_prior_kind IS NULL)))`. Same change made in the migration file so a re-apply matches.
- **SQL selftest, second run: PASS.** `--expect-error brain_family_listing_learning_selftest_passed` -> `PASS ... rolled back with expected message`. After: patterns 0, refusals 0, transfers 0 (fixtures rolled back).
- **Read-only check** (`brain-family-listing-learning-check.sql --split`): 4/4 tables true; members 48, teach_only 3 (frozen coins), families 18, variation groups 22; patterns 0; active refusals 0; active transfers 0; frozen receivers 0.
- **RLS audit: PASS.** `--audit-rls brain_family_members,brain_family_patterns,brain_family_refusals,brain_family_transfers` -> `RLS_AUDIT_PASSED`: RLS on; policies `_admin_select(SELECT)` + `_service_role_all(ALL)` on each; anon/PUBLIC denied, authenticated SELECT-only; non-admin authenticated SELECT returned 0 rows; REST anon probe HTTP 401 on all four. Check script agrees (anon_select false, auth_insert false, service_insert true).
- **Functions deployed (touched only):** `brain-ebay-pulse` v69 -> v70 (2026-12-20 09:01:55 ET) and `brain-safe-act` v59 -> v60 (09:01:59 ET). These are the only entry points that import plan 64 modules (`familyListingLearningClose.ts` in pulse; `familyListingLearningCreate.ts` in safe-act; `listingTextOptimize.ts` -> `familyListingLearningText.ts`, bundled by both). `supabase/config.toml` has an unrelated local `[local_smtp]` edit; temporarily set to `[inbucket]` for the deploy and restored byte-for-byte (hash match true).
- **Unauthenticated write 401: PASS.** `invoke-brain-pulse.mjs --fn brain-ebay-pulse --unauth-check` -> `PASS: unauthenticated POST brain-ebay-pulse -> 401`; same for `brain-safe-act` -> 401.
- **Function count:** 99 before -> 99 after (no new Edge function). No cron job names or commands mention family (query returned 0 rows); no cron armed.
- **Dry family-learning read writes nothing: PASS.** `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate --dry-run` -> HTTP 200, `dry_run: true`, evaluated 44, held 44, closed 0, `writes: 0`; `family_learning: { dry_run: true, considered: 0, wrote: 0, rows: [], skipped: null, errors: [] }`; revive `rows_written: 0`.
  - Before: members 48 (max updated_at 2026-12-20T14:00:23.241Z), patterns 0, refusals 0, transfers 0, brain_experiments 98 total / 46 active, max updated_at 2026-12-20T13:24:06.320Z, max closed_at 2026-12-17T00:48:27.876Z, brain_decisions 525.
  - After: identical on every field.
- No marketplace writes, no push to main, no `supabase db push`.


---

## Phase 12 - Live smoke (GATED)

Run 2026-12-20 ~09:15 ET. Authorization: README gated-run note (Justin approved phase 12 live smoke + restore; Auto-run-gated on).

- **Dry pick of a family probe: none eligible.** `brain-ebay-pulse` `{mode: listing_text_optimize, dry_run: true}` -> HTTP 200, `dry_run: true`, considered 48, eligible 0 (open_experiment 45, no_stock 3), calls 0, written 0, would_write 0, failures 0. Cap 0/12 used.
- **Pattern state:** `brain_family_patterns` 0, `brain_family_transfers` 0, active refusals 0, frozen receivers 0 (check script). No plan 67 `target_keep` has taught a pattern yet, so there is no family transfer to smoke.
- **Live transfer smoke: not required, not run.** A transfer can only start from a real pattern; inserting a fake pattern into live tables to force an eBay write would be fabricated evidence. The transfer path stays covered by the phase 5-10 selftests and will be proven on the first real `target_keep`. No eBay write, so nothing to restore; no smoke text live.
- **Frozen coins untouched:** KK-0067, KK-0069, KK-0067-0069B products `updated_at` + name hash identical before and after; 0 `brain_act_log` rows mentioning them in the last 24h; all three are `teach_only` in `brain_family_members`.
- `brain_experiments` max updated_at unchanged (2026-12-20T13:24:06.320Z), total 98.
- No marketplace writes, no DNL / backorder touched, no push to main.



---

## Phase 13 - Scoped push + close (GATED)

Run 2026-12-20 ~09:30 ET. Authorization: README gated-run note (Justin approved phase 13 scoped push + close; Auto-run-gated on).

- All earlier PHASES rows 1-12 Done. Temp worktree off origin/main (detached), no force push.
- Pushed only plan 64 files: plan docs, runbook + two runbook pointers, family modules, selftests, SQL scripts, migration 20270252, activityCopy/familyTransferCopy, listingTextOptimize.ts (plan 64 hunks only vs origin), and plan 64 hunks only in brain-ebay-pulse and brain-safe-act; three indexes + roadmap row flips.
- Not pushed (not plan 64): other uncommitted local edits in pulse / safe-act / nightly files and optimizerDailyCap.ts.
- Status Done (2026-12-20) and Auto-chain off on README; Done on the three indexes.

