# KK Brain title and listing text optimizer — evidence

## Phase 6 - apply + deploy + schedule (2026-12-13, ~9:22 PM ET)

Owner approval t179u (Auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. No eBay write, no cron armed, no secrets printed.

| Check | Result |
|---|---|
| Migration 20270234_listing_text_optimizer.sql | Applied via brain-exec-sql.mjs (exit 0) |
| Seeds (check.sql) | act_type_enabled.ebay_listing_text_auto false; daily_caps.ebay_listing_text_auto 3; acts_enabled true; manual ebay_listing_text true / cap 10000 unchanged |
| SQL selftest (--expect-error brain_listing_text_optimizer_selftest_passed) | PASS (rolled back) |
| RLS audit (--audit-rls brain_listing_text_champions,brain_listing_text_trials) | RLS_AUDIT_PASSED; RLS on, admin SELECT + service ALL policies, anon/PUBLIC denied, non-admin reads 0 rows, anon REST probe 401 on both |
| Function count before / after | 98 / 98 |
| brain-safe-act before / after | v22 (2026-12-14 00:05 UTC) / v23 (2026-12-14 02:21 UTC), --no-verify-jwt (unchanged) |
| brain-ebay-pulse before / after | v21 (2026-12-14 00:05 UTC) / v22 (2026-12-14 02:21 UTC), --no-verify-jwt (unchanged) |
| Unauthenticated POST brain-safe-act listing_auto | 401 |
| Unauthenticated POST brain-ebay-pulse listing_text_optimize | 401 |
| Nightly dry_run (invoke-brain-pulse.mjs --mode listing_text_optimize --dry-run) | ok true; considered 18, eligible 9 (skipped: open_experiment 5, no_stock 1, variation_group 3); written 0, would_write 0; stopped act_type_disabled (flag false as designed); failures [], health_note null |
| Writes during dry run | trials 0/0, champions 0/0, brain_experiments 36/36, brain_decisions 227/227 (before/after) |
| Cron brain-listing-text-optimize-daily | Not scheduled (phase 7 arms it) |

**RLS note:** the first audit's anon REST probe returned 404 (PGRST205, PostgREST schema cache not yet reloaded). After NOTIFY pgrst 'reload schema' both probes returned 401.

## Phase 7 - live smoke + arm (2026-12-13, ~9:35 PM ET)

Owner approval t179u (Auto-run-gated on, live title revisions approved). Run by Smojo from DESKTOP-OBNQ0IS. No secrets printed.

| Check | Result |
|---|---|
| Fix 1: `ebay-manage-listing` auth | Cron/service callers got 401 on `get_item`: the edge env service key is not a JWT, so `decodeJwtRole` failed. Now also accepts the exact env service key (`isServiceRoleBearer`, constant-time). Deployed `--no-verify-jwt`. Unauthenticated POST still 401. Also unblocks plan 52 `listing_create_auto`. |
| Fix 2: `brain-safe-act` auto ctx | `apikey` header for the two cron/service ctxs (listing_auto, listing_create_auto) now uses the service key so the gateway accepts the non-JWT bearer. Redeployed. |
| Fix 3: model draft | `gpt-5-mini` returned HTTP 404 from the edge OpenAI key; `draftOneField` now retries once with `DRAFT_MODEL_FALLBACK` `gpt-4o-mini` on 404 and puts the model and OpenAI error code in `detail`. Selftests (core, p4, p5) exit 0. Redeployed `brain-safe-act` and `brain-ebay-pulse`. |
| SKU | KK-0071 Latte Cup Charm Keychain (single SKU, `ebay_do_not_list` false, no group key, not backorder) |
| Smoke write (`is_test` true, title) | Trial `4bfaee0d-fd9f-435c-883f-37ea7f50bef5`, written true, read_back true, validation passed (IP/VeRO, stuffing, promo, contact, accuracy, 80 chars) |
| Before | Latte Coffee Cup Keychain Heart Latte Art Bag Charm Coffee Bean Keyring Gift |
| Smoke after | Latte Cup Charm Keychain Coffee Bean Bag Charm for Coffee Lovers |
| Restore | `listing_auto` restore: restored true, read_back true, restore trial `582b16ca-6d60-4df9-9bdf-87d5cc6c9617`; independent `get_item` shows the original title live. Test experiment `744e281f-5948-4bc1-9f91-7e6115706abe` cancelled. |
| Flag | `act_type_enabled.ebay_listing_text_auto` true; cap 3; `acts_enabled` true |
| Cron | jobid 117 `brain-listing-text-optimize-daily` `0 8,9 * * *` active, `x-cron-secret` header, mode `listing_text_optimize`, timeout 120000 |
| Other crons | 96, 97, 111, 113, 114, 115, 116: schedule, active and md5(command) unchanged |
| Nightly dry run (flag on) | ok true, gate ok, eligible 9, would_write 3 (KK-0071, KK-0073, KK-0069 titles), written 0, failures 0 |
| Note | `ebay-manage-listing` still trusts any JWT whose payload says `service_role` without checking the signature (old behavior, not changed here). Worth hardening later. |

## Phase 8 - push + close (2026-12-13, ~9:50 PM ET)

Owner approval t179u (Auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. Scoped push from a temp worktree off origin/main (c95d32e), no force. No marketplace write, no secrets printed. Selftests (core, p4, p5) exit 0 in the worktree; node --check crewAutomations.js passes.

| Check | Result |
|---|---|
| Code commit | 5af8124 (c95d32e..5af8124 on main) |
| Files pushed (26) | supabase/migrations/20270234_listing_text_optimizer.sql; scripts/supabase/brain-listing-text-optimizer-selftest.sql, -check.sql, -rollback.sql; supabase/functions/_shared/listingTextOptimize.ts, listingTextOptimizeCore.ts, listingTextOptimizeNightly.ts; supabase/functions/brain-safe-act/index.ts; supabase/functions/brain-ebay-pulse/index.ts; supabase/functions/ebay-manage-listing/index.ts; scripts/brain/49-listing-text-optimizer-selftest.mjs, -p4-selftest.mjs, -p5-selftest.mjs; supabase/SETUP_LISTING_TEXT_OPTIMIZE_CRON.sql; scripts/supabase/schedule-listing-text-optimize-cron.mjs; supabase/SETUP_EBAY_SYNC_CRON.sql; supabase/SETUP_EBAY_FINANCES_CRON.sql; js/admin/brain/crewAutomations.js; docs/ops/listing-text-optimizer.md; plan 49 README, PHASES, PROMPTS, EVIDENCE; docs/plans/README.md, docs/plans/brain/README.md, docs/plans/roadmap.md (plan 49 row only, inserted into the origin/main version) |
| Shared files checked | brain-safe-act, brain-ebay-pulse and ebay-manage-listing diffs vs origin/main contain only plan 49 changes; crewAutomations.js diff is only the plan 49 row (status running) |
| Not pushed | products.html, listingDraft.js, .vscode/settings.json, docs/todoPersonal.md, other plans uncommitted edits |
| Status | README Done (2026-12-13), Auto-chain off; three index rows Done (2026-12-13) |
| Docs commit | this EVIDENCE section and PHASES phase 8 Done, pushed as a follow-up docs commit |

## Post-close hardening addendum (2026-12-13, ~9:55 PM ET)

Requested after plan 49 closed, before the 4:00 AM ET run of cron 117.

1. **Added-brand IP rule.** `listingTextOptimizeCore.ts` now refuses a drafted title or description that adds a brand or licensed term not already in the current live title: Apple, iPhone, iPad, AirTag, AirPods, MacBook, Apple Watch, MagSafe, Samsung, Nintendo, PlayStation, Xbox, Lego, Nike and other consumer brands, car brands, and licensed characters (Labubu, Pokemon, Disney, Sanrio, Marvel, anime, Star Wars and others). It also refuses "genuine", "authentic", "original" or "OEM" together with any brand, even when the brand was already in the live title. The refusal reason is `ip_risk` with detail `added:<term>` or `claim_with_brand:<term>`. `listing_auto` passes the live title (`liveTitle`) so descriptions are checked against the live title. 13 selftests added.
2. **`ebay-manage-listing` auth lockdown.** The unsigned `decodeJwtRole(...) === "service_role"` check is removed. Accepted callers are now: the exact env service role key (constant-time), a legacy `service_role` JWT only when Supabase Auth accepts its signature (Auth admin endpoint returns 200), the cron secret (`x-cron-secret` header or bearer, constant-time), or a signed-in admin session. `brain-safe-act` keeps calling with the env service key, so the plan 52 auto-list and plan 49 nightly paths are unchanged.

Verification (deployed):
- Probes against `ebay-manage-listing` with an unknown action: no auth 401; forged unsigned `service_role` JWT 401; forged `alg=none` `service_role` JWT 401; random bearer 401; wrong `x-cron-secret` 401; cron secret header passed auth (500 unknown action); env service role key passed auth (500 unknown action).
- Plan 49 dry run: `brain-ebay-pulse` `listing_text_optimize` dry_run returned 200, considered 18, eligible 9, would_write 3, written 0, draft_failures 0; `listing_auto` dry_run for KK-0071 returned 200 with the live title read back through `ebay-manage-listing`.
- Plan 52 dry run: `listing_create_after_receive` dry_run returned 200 (queue empty, nothing due); `listing_create_auto` dry_run for KK-0031 returned 200, skipped `active_qty_sync` (already listed, qty sync owns it), no eBay create call.
- Selftests: 49 core 94/0, 49 p4 80/0, 49 p5 51/0, 52 188/0, 28 p6, p7, p8, p9 exit 0, 28 p14 30/0.
- Deployed `ebay-manage-listing`, `brain-safe-act` and `brain-ebay-pulse` with `--no-verify-jwt`.
- Legacy signed service_role JWT path was not probed live (the local key is the new non-JWT key); admin session path unchanged and not probed.