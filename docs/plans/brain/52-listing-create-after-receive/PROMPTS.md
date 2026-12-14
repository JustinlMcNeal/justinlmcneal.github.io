# KK Brain listing create after receive — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/listing-create-after-receive phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below. Hard rules: DO-NOT-LIST (`ebay_do_not_list`) and site-only backorder SKUs never reach eBay; real item photos only; IP rules (no Apple logo or genuine Apple, car-brand logos, military coins, unmarked replica US coins, avoid licensed characters on eBay); no customer email or push; no spend; no secrets or buyer names in output; never open `bots.json` or `.env`; no `supabase db push`; no `functions download` in the repo root; no `node:*` imports under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; deploy with `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (`--use-api` on 502); push only from a temp worktree off `origin/main`, no force. Gated phases 6, 7, 8 are owner-approved (t177u, 2026-12-13); run them. Build on plan 28 (`brainListingCreateDraft.ts`, `listing_create_*` modes, groups, undo) and plan 48 (qty sync). Mark Exit true only; on failure mark Blocked without `-Chain` and stop. Evidence goes in `EVIDENCE.md`.
## Phase 1 — Promote + findings

```text
Do KK brain/listing-create-after-receive phase 1. SOLO.

Read: README (Audit, Locked decisions); PHASES phase 1; plan 28, 48, 13, 27, 31 Status; the required files in the row.

Do: Do exactly the PHASES phase 1 row. Read-only except the README "Phase 1 findings", the three indexes and the roadmap.

Exit when: findings are in the README; indexes Active; phase 1 Done.
Do not: apply SQL; deploy; create a listing; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/52-listing-create-after-receive -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 2 — Schema + SQL checks

```text
Do KK brain/listing-create-after-receive phase 2. SOLO.

Read: README Locked decisions; PHASES phase 2; supabase/migrations/20270233_sale_channel_qty_sync.sql and 20270217_v_brain_qty_raise_candidates.sql (queue, claim and is_admin view patterns); receive_parcel_import_inventory definition (read-only query); v_brain_listing_coverage.

Do: Do exactly the PHASES phase 2 row. Check prefix 20270237 is free. Add the single-row go_live_at config and the no-backfill rule (README Locked decisions Go-live, Trigger, Scan): the trigger fires only when inventory_received_at goes from NULL to not NULL and is on or after go_live_at and reads stock_ledger rows with reason parcel_receive for that import.

Exit when: three SQL scripts and the migration exist, header NOT APPLIED, check SQL has no writes; phase 2 Done.
Do not: apply SQL; add an Edge function.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/52-listing-create-after-receive -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 3 — Pure core

```text
Do KK brain/listing-create-after-receive phase 3. SOLO.

Read: README Locked decisions; PHASES phase 3; supabase/functions/_shared/brainListingCreateDraft.ts (read only).

Do: Do exactly the PHASES phase 3 row. Pure TS, zero Deno, URL or node: imports. Cover every case named in the row, including go-live eligibility (before, equal, after go-live; null go-live; null received time), including the IP-risk matcher with positive and negative names.

Exit when: node scripts/brain/52-listing-create-after-receive-selftest.mjs exits 0; phase 3 Done.
Do not: call eBay.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/52-listing-create-after-receive -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 4 — Auto mode

```text
Do KK brain/listing-create-after-receive phase 4. SOLO.

Read: README Locked decisions; PHASES phase 4; supabase/functions/brain-safe-act/index.ts listing_create sections; _shared/brainListingCreateDraft.ts; _shared/listingCreateAfterReceiveCore.ts; scripts/brain/28-listing-creation-pipeline-p8, p9, p14 selftests.

Do: Do exactly the PHASES phase 4 row. Reuse plan 28 handlers; do not fork them. Refuse products received before go_live_at (before_go_live). Idempotency: never confirm when the product is active or draft without a resumable applied act; resume publish for a draft. Add the mode to the auth, allowlist and AWAY handling that plan 28 uses (away mode blocks price-type acts: respect AWAY_PRICE_ACTS, and note that the auto run refuses when away_mode is on). Type-strip and node --check edited TS; run plan 28 selftests p6 to p9 and p14.

Exit when: selftests and syntax checks pass; no new Edge function; phase 4 Done.
Do not: deploy; call eBay; change the manual Confirm behavior.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/52-listing-create-after-receive -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 5 — Pulse mode, cron, catalog, runbook

```text
Do KK brain/listing-create-after-receive phase 5. SOLO.

Read: README Locked decisions (Worker, Holds and health); PHASES phase 5; supabase/functions/brain-ebay-pulse/index.ts (qty_raise_scan mode as the pattern); supabase/SETUP_SALE_CHANNEL_SYNC_CRON.sql and scripts/supabase/schedule-sale-channel-sync-cron.mjs as cron patterns; js/admin/brain/crewAutomations.js.

Do: Do exactly the PHASES phase 5 row. Keep the secret placeholder in repo files. Do not apply, deploy or push.

Exit when: mode and cron files exist; node --check passes on crewAutomations.js; selftests pass; phase 5 Done.
Do not: deploy; apply; push.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/52-listing-create-after-receive -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 6 — Apply + deploy + schedule (GATED, auto-approved)

```text
Do KK brain/listing-create-after-receive phase 6. SOLO.

Read: PHASES phase 6; the migration and selftest SQL; EVIDENCE.md.

Do: Do exactly the PHASES phase 6 row in order: apply migration and stamp go_live_at = now() if not already set, recording it in UTC and ET and the queue count in EVIDENCE.md; SQL selftest (must include the no-backfill cases) with --expect-error brain_listing_create_after_receive_selftest_passed; RLS audit of the queue and view (non-admin sees 0 rows); record function count and current versions; deploy brain-safe-act then brain-ebay-pulse; unauthenticated listing_create_auto returns 401; function count unchanged; schedule the cron; read cron.job back.

Exit when: migration applied; selftest passed; RLS passed; 401 holds; cron active; evidence updated; phase 6 Done.
Do not: supabase db push; print secrets or the cron command.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/52-listing-create-after-receive -Phase 6 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 7 — Live proof (GATED, auto-approved)

```text
Do KK brain/listing-create-after-receive phase 7. SOLO.

Read: PHASES phase 7; EVIDENCE.md; README Locked decisions.

Do: Do exactly the PHASES phase 7 row. If away_mode is on, turn it off through settings_update only for the proof and restore its prior value after. Run dry_run first. Publish at most 1 item: the existing draft product (only pre-existing item allowed), otherwise one product received on or after go_live_at. If a parcel is actually received during the run its eligible products may be published instead. Never list a pre-existing not_listed product (Justin 12/13 "just those 2"). If no allowed candidate exists, publish nothing, prove the hold path, the no-backfill no-op (queue has no pre-go-live products) and the second-run no-op, and mark Done. Read back each listing on eBay. Restore flags and caps to the intended final state (listing_create_auto true) and record them.

Exit when: read-backs recorded; second run makes no write; hold bell proven; flags recorded; phase 7 Done.
Do not: touch a DNL, backorder or IP-risk SKU; withdraw; change price, text or ads; contact a customer.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/52-listing-create-after-receive -Phase 7 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 8 — Push + close (GATED, auto-approved)

```text
Do KK brain/listing-create-after-receive phase 8. SOLO.

Read: PHASES phase 8; EVIDENCE.md; README.

Do: Do exactly the PHASES phase 8 row. Copy the named files into a temp worktree off origin/main, commit, push HEAD:main without force, record the hash, verify brain-safe-act and brain-ebay-pulse on main equal the deployed source. Then set Status Done (date) and Auto-chain off on the README and the three indexes (push that docs commit too). Keep products.html, listingDraft.js and unrelated working-tree changes off main.

Exit when: named files are the only pushed files; main equals deployed; four Status values Done; phase 8 Done with no -Chain.
Do not: push unrelated files; force push; start another plan.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/52-listing-create-after-receive -Phase 8 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```n
