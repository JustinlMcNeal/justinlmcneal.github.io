# KK Brain listing create after receive — evidence

## Phase 6 - apply + deploy + schedule (2026-12-13, ~7:05 PM ET)

| Check | Result |
|---|---|
| Migration 20270237_listing_create_after_receive.sql | Applied via brain-exec-sql.mjs (exit 0) |
| go_live_at | 2026-12-14 00:04:41.785 UTC = 2026-12-13 7:04:41 PM ET (stamped by migration section 7) |
| Queue rows after apply | 0 (no pre-existing product queued; no backfill) |
| Seeds | act_type_enabled.listing_create_auto false; daily_caps.listing_create_auto 10 (phase 7 flips the flag) |
| SQL selftest (--expect-error brain_listing_create_after_receive_selftest_passed) | PASS (rolled back), incl. section 8 go-live / no-backfill cases |
| RLS audit (--audit-rls brain_listing_create_queue,brain_listing_create_config --views v_listing_create_after_receive_health) | RLS_AUDIT_PASSED; non-admin reads 0 rows on all three; anon REST probe 401 on all three |
| Function count before / after | 98 / 98 |
| brain-safe-act before / after | v21 (2026-12-13 20:52 UTC) / v22 (2026-12-14 00:05 UTC), --no-verify-jwt (unchanged) |
| brain-ebay-pulse before / after | v20 (2026-12-13 17:42 UTC) / v21 (2026-12-14 00:05 UTC), --no-verify-jwt (unchanged) |
| Unauthenticated POST brain-safe-act listing_create_auto | 401 |
| Unauthenticated POST brain-ebay-pulse listing_create_after_receive | 401 |
| Cron listing-create-after-receive-every-10m | jobid 115, */10 * * * *, active, timeout_milliseconds 120000 |
| Crons 113 / 114 | still active |

**Selftest fix during phase 6:** the first run failed at "health view rows 0 want 1 (postgres)". The view filters on is_admin() or auth.role() = 'service_role', so an owner session with no JWT claims sees 0 rows by design. The selftest now expects 0 for the no-claims session; the non-admin (0) and service role (1) checks are unchanged. No migration change.

**RLS note:** the first audit's anon REST probe on the new queue table returned 404 (PostgREST schema cache not yet reloaded). After NOTIFY pgrst 'reload schema' all three probes returned 401.

## Phase 7 - live proof (2026-12-13, ~7:09 PM ET)

Owner approval t177u (auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS via `node scripts/brain/52-listing-create-after-receive-p7-proof.mjs` (start 2026-12-14 00:08:55 UTC). No eBay write, no customer contact, no price/text/ad change, nothing withdrawn.

| Check | Result |
|---|---|
| Away mode | false before and after (no toggle needed) |
| settings_update (admin, is_test) | HTTP 200 ok, decision 91408b86-3b14-4f77-aaa7-df30fadf18b2: act_type_enabled.listing_create_auto false -> **true**, daily_caps.listing_create_auto **10**; acts_enabled true; plan 28 listing_create false / cap 1 unchanged |
| Allowed candidates | **None.** Only draft product is KK-0034 (ebay_do_not_list = true, never touched). Parcels received on or after go_live_at: 0; received products after go-live: 0. So nothing published (0 of max 1), as PROMPTS allows. |
| Pulse dry_run | HTTP 200 ok, due 0, written 0 |
| Live run 1 | HTTP 200 ok; scan ready 0, enqueued 0; claimed 0, published 0, held 0, skipped 0, dead 0, failures [], health_note null |
| Live run 2 (no duplicate / no write) | Same as run 1: enqueued 0, claimed 0, written 0 |
| No-backfill no-op | Queue rows 0 before and after (0 pre-go-live rows); active products by ebay_status unchanged (active 26, draft 1, ended 6, not_listed 43); 0 listing_create act-log rows, 0 listing_create bells, 0 health bells since start |
| IP-risk pre-existing probe | listing_create_auto dry_run on KK-1031 (Labubu, not_listed): skipped `before_go_live` (received never < go_live), queue not written, hold_bell null, no steps (no eBay call) |
| Hold path / hold bell | Not reachable live without a post-go-live receive (go-live gate runs before the hold gate, by design; the only draft is DNL). Proven by selftest: `scripts/brain/52-listing-create-after-receive-selftest.mjs` (ip_risk/missing cost gates, one bell per product per ET day theme listing_create with decision id, only held outcomes write a bell, bell failure never changes result) (188 passed, 0 failed, exit 0 at this run). First real receive will exercise it live under the cron. |
| Final flags | acts_enabled true, away_mode false, listing_create_auto **true**, daily_caps.listing_create_auto **10**; cron 115 listing-create-after-receive-every-10m left active |
| Cron read-back | jobid 115 active true |

## Phase 8 - push + close (2026-12-13, ~7:20 PM ET)

Run by Smojo from DESKTOP-OBNQ0IS. Scoped push from a temp worktree off origin/main (c58b9c1), no force. Unrelated working-tree changes (products.html, listingDraft.js, other plans) left off main.

| Check | Result |
|---|---|
| Code commit | 4f26168 pushed HEAD:main (fast-forward from c58b9c1) |
| Pushed files (code commit) | supabase/migrations/20270237_listing_create_after_receive.sql; scripts/supabase/brain-listing-create-after-receive-selftest.sql, -check.sql, -rollback.sql; supabase/functions/_shared/listingCreateAfterReceiveCore.ts; supabase/functions/brain-safe-act/index.ts; supabase/functions/brain-ebay-pulse/index.ts; scripts/brain/52-listing-create-after-receive-selftest.mjs; scripts/brain/52-listing-create-after-receive-p7-proof.mjs; scripts/supabase/schedule-listing-create-after-receive-cron.mjs; supabase/SETUP_LISTING_CREATE_AFTER_RECEIVE_CRON.sql; js/admin/brain/crewAutomations.js; docs/ops/listing-create-after-receive.md |
| Docs commit | plan 52 README, PHASES, PROMPTS, EVIDENCE; docs/plans/README.md, docs/plans/brain/README.md, docs/plans/roadmap.md (plan 52 row only added to the main copies) |
| Main equals deployed | supabase functions download (--use-api, temp dir) of brain-safe-act and brain-ebay-pulse: index.ts on origin/main identical to deployed; all 62 deployed source files identical to the pushed tree; their whole _shared import closure already matched origin/main |
| crewAutomations.js | main copy was UTF-16; pushed as UTF-8 with only the plan 52 Listing creation entry changed; node --check passes |
| Status | Done (2026-12-13) and Auto-chain off on README and the three indexes |
