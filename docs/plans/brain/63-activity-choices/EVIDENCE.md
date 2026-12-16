# Plan 63 — Evidence

## Phase 5 — Apply + deploy (2026-12-16, Smojo, owner standing go / Auto-run-gated on)

**Backup:** `backups/plan63-phase5-20261216-182923/` (functions-before/after.json, pre-state, migration copy, audit logs, config.toml worktree copy). Pre-state: `brain_choice_snoozes` and `v_brain_choice_snoozes_active` did not exist (new objects, no data to restore).

**SQL:** `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270250_brain_activity_choices.sql` → APPLIED, exit 0. `NOTIFY pgrst, 'reload schema'` so REST sees the new objects.

**Grant/RLS audit:** `--audit-rls brain_choice_snoozes --views v_brain_choice_snoozes_active` → RLS_AUDIT_PASSED (RLS on; admin SELECT policy; view security_invoker; anon/PUBLIC denied; authenticated SELECT-only; non-admin reads 0 rows; REST anon probe 401 on both). First run failed only on REST 404 (schema cache), passed after reload. service_role ALL.

**Deploy (`--no-verify-jwt`):** brain-safe-act v51→v52, brain-ebay-pulse v59→v60, process-sale-channel-sync-queue v23→v24 (only functions importing shared cores this plan edited). Note: working-tree `supabase/config.toml` has `[inbucket]`→`[local_smtp]` (CLI 2.72.4 rejects it); deployed with HEAD config temporarily swapped in, worktree file restored unchanged afterward.

**Unauth write:** POST without auth → 401 on all three functions.

**Function count:** 98 before, 98 after (unchanged). No new function.

**Live writes:** none. `brain_choice_snoozes` rows = 0. No marketplace write, no `supabase db push`, no UI push.

## Phase 6 — Live smoke + scoped push + close (2026-12-16, Smojo, owner standing go / Auto-run-gated on)

Scratch scripts and raw output: `backups/plan63-phase6-smoke/` (not pushed).

**Dry first:** selftests `63-activity-choices` 25/0, `-p2` 19/0, `-p3` 67/0. Sale-sync worker `process-sale-channel-sync-queue` invoked with `preview: true` (writes nothing).

**Ads pause/restore at 0 qty: SKIPPED (no eligible listing). No live eBay write.** Worker preview `adsPause`: scanned 27 advertised listings, paused 0 — every one is `in_stock` (sellable ≥ 1), `protected_coin` (KK-0067, KK-0069, KK-0067-0069B) or `do_not_list` (KK-0025, KK-0034, KK-0034B). No advertised, non-coin, non-DNL, non-backorder listing at listing-level sellable 0 exists, so no pause/restore test was run. `adsRestore` preview: 1 scanned (KK-0001, ad already off, `still_zero`), restored 0.

**Activity default (last 7 days, noise + test hidden):** 644 rows, oldest 2026-12-09 21:51 ET, newest 2026-12-16 17:29 ET. Client buckets (`activityBucket.js` on live `v_brain_activity` rows): happened 569, notes 41, blocked 30, needs_me 4.

**Needs me = choice rows only:** 4 rows — 3 season tilt proposals (Christmas, Valentine's Day, Winter beanie) + 1 unreceived restock parcel (Receive/Deny). No experiment occupancy, auto-lever, note or status rows in the bucket.

**Deny → 14-day snooze:** one `[TEST]` bell (theme `plan63_smoke`, sku KK-TEST63, `payload.is_test`) denied through the shipped `runChoiceMode` `choice_deny` code (service client; HTTP path needs an admin JWT, unauth already 401 in phase 5). Result: bell dismissed, `brain_choice_snoozes` row `KK-TEST63|plan63_p6_smoke` with `until` = now + 14.000 days, `marketplace_write: false`. **Restored:** snooze row and test bell deleted; `brain_choice_snoozes` = 0 rows, no KK-TEST63 bells left.

**Conservative hold fill / KK-0005:** `listing_create_auto` dry runs (cron auth, `dry_run: true`): KK-0005 → skipped `ended_relist`, `published: false`, `ebay_create_call: false` (not listed). KK-0013B (only open `brain_listing_create_queue` hold, `missing_specifics` Type/Color/Department) → skipped `before_go_live` (never received), no write. Shipped `planHoldAutofill` on live data: KK-0005 → `refuse do_not_list`; KK-0013B → 26 same-category live peers but 0 applied peer aspect sets and no product/variant value, so **no guess is made and the hold stays** (true gap → Fix / Leave off). No live hold currently has a fillable gap, so the guess-logging path (`autofill_guesses` on the decision) is covered by the p3 selftest fixtures, not a live row.

**Live writes this phase:** only the test bell + test snooze above, both deleted. No marketplace write, no coin/DNL touch, no customer email/push, no spend.

**Scoped push:** temp worktree off `origin/main` (rebased on plan 65's `cdc07e5`/`1758b2d`, which landed mid-phase and carried its own floor hunks), no force. Pushed only plan 63 files: Activity UI (`activity.js`, `activityCopy.js`, `crewMobile.js`, new `activityBell/Bucket/ChoiceKind/Choices.js`), new `brainChoice.ts`, `brainChoiceCore.ts`, `holdAutofillCore.ts`, migration `20270250`, plan 63 changes to shared writers (`brain-safe-act`, `brain-ebay-pulse`, `process-sale-channel-sync-queue`, `adsOosPause*`, `brainPulseSensors`, `brainQtyRaiseScan`, `brainRevive`, `brainSeasonMode`, `bundleListingCreate*`, `listingCreateAfterReceiveCore`; diff vs `origin/main` checked for zero plan 65 floor references), plan 63 selftests (+ 28-p14, 52 selftest updates), plan 56 RUNBOOK pointer, plan 63 docs, plan 63 rows in `docs/plans/README.md`, `docs/plans/brain/README.md`, `docs/plans/roadmap.md`. Not pushed: `.vscode/settings.json`, `docs/todoPersonal.md`, plan 64 docs, other plans' uncommitted edits, `backups/`.
