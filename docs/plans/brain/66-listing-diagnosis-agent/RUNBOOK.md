# Runbook — plan 66 listing diagnosis agent

## Summary

Operator steps for the daily diagnosis (3:15 AM ET), review (3:40 AM ET), and the optimizer writes that follow. Overview: [`docs/ops/listing-diagnosis-agent.md`](../../../ops/listing-diagnosis-agent.md). Contract: [`CAUSES.md`](CAUSES.md). Reviewer orders: [`LISTING-AGENT.md`](LISTING-AGENT.md). Evidence: [`EVIDENCE.md`](EVIDENCE.md).

All SQL goes through `node scripts/supabase/brain-exec-sql.mjs`. Never `supabase db push`. Apply, deploy, cron, the live night, bot create, and the push are gated (phases 23–28).

## Parts

| Part | Where |
|---|---|
| Table | `brain_listing_diagnoses` — `supabase/migrations/20270256_brain_listing_diagnosis.sql` (NOT APPLIED until the gated apply) |
| Diagnose mode | `brain-ebay-pulse` mode `listing_diagnose` — `_shared/listingDiagnosisMode.ts`, `listingDiagnosisCore.ts` |
| Review mode | `brain-ebay-pulse` mode `listing_review` — `_shared/listingReviewMode.ts` |
| Consumers | `_shared/listingDiagnosis{Text,Photo,Money,Category,MultiBuyPack}Consumer.ts` |
| Crons | phase 21 SQL: `listing_diagnose` 3:15 AM ET, `listing_review` 3:40 AM ET (Eastern hour guard) |
| UI | Performance (`js/admin/brain/performance*.js`), what-needs-me (`activityBucket.js`), Activity (`activityCopy.js`) |

## Clocks (Eastern)

Diagnose 3:15 · review 3:40 · title 4:00 · photos 4:30 · pack 5:30 · price/ads/Best Offer/site price 6:15. Multi-buy runs inside `evaluate` at 3:00 and holds until it has a same-day diagnosis.

## Causes, rank, caps

- One cause and one lever per listing (variation group = one listing). Profit causes first on a labeled loss, then visibility, click, conversion. See [`CAUSES.md`](CAUSES.md).
- Rank = expected profit. Reviewer may reorder with a data reason. Existing daily caps stop the night; $2 floor, 10% move, and 14-day churn unchanged.
- Family freeze (plan 64) wins for that lever. One open experiment per listing.

## Fail-closed hold

A failed pass, or any active eBay listing without today's row, holds title, photo, price, ads, Best Offer, site price, category, specifics, multi-buy, and pack writes. Qty sync, revive, seller offers, and listing create are not held.

## Usage skip

At 70% weekly usage or away mode, `listing_review` marks rows `skipped`. Writes use the diagnosis lever and rank; no lever change or reorder.

## Daily check (read-only)

1. Today's rows: `SELECT count(*) FROM brain_listing_diagnoses WHERE diag_date = (now() AT TIME ZONE 'America/New_York')::date;` — expect one per active eBay listing (48 at phase 1).
2. Review state: count by `review_status` (pending / confirmed / changed / skipped).
3. What-needs-me: only exceptions; no healthy rows.
4. Activity: each write or hold names its cause.

## Manual runs

- Dry audit (no writes): `node scripts/brain/66-listing-diagnosis-audit.mjs`
- Dry pulse (after deploy): `node scripts/supabase/invoke-brain-pulse.mjs --body '{"mode":"listing_diagnose","dry_run":true}'` and the same with `"mode":"listing_review"`.
- Selftests: `node scripts/brain/66-listing-diagnosis-selftest.mjs`, `66-listing-review-selftest.mjs`, `66-listing-diagnosis-writer-selftest.mjs`, the `66-listing-*-consumer-selftest.mjs` files, `66-activity-cause-copy-selftest.mjs`, `66-listing-hold-all-proof.mjs`.

## Smojo path (before KK Listings)

Diagnosis -> Smojo reviews at 3:40 AM ET -> confirm / change with data reason / reorder -> optimizers write only the named lever. Exceptions go to what-needs-me plus a Smojo ping to Justin.

## KK Listings path (after phase 26)

Diagnosis -> KK Listings reviews -> reports to Smojo -> optimizers write. KK Listings never writes, ends, or creates a listing and never talks to Justin. Orders: [`LISTING-AGENT.md`](LISTING-AGENT.md). Routing: plan 38 [`ROUTING.md`](../38-crew-bots-and-mobile/ROUTING.md).

## Rollback

Pick the smallest step that fixes the problem. None of these ends a listing, writes a marketplace value, or touches do-not-list rows.

1. **Stop the review only** (bad lever changes): unschedule the `listing_review` cron via `brain-exec-sql.mjs` (`SELECT cron.unschedule('<job name from phase 21 SQL>');`). Rows stay `pending`; writes use the diagnosis lever.
2. **Stop diagnosis** (bad causes): unschedule the `listing_diagnose` cron the same way. With no same-day row the consumers hold every listing-optimizer write (fail closed). Qty sync, revive, seller offers, and listing create keep running.
3. **Remove the gate** (resume optimizers without plan 66): `git revert` the plan 66 consumer commits, then `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Confirm one dry optimizer run writes as before plan 66.
4. **Table** `brain_listing_diagnoses`: keep it for history. Drop only after step 3 is live, via `brain-exec-sql.mjs`; dropping first holds all listing-optimizer writes.
5. **KK Listings bot** (after phase 26): pause or remove the bot; Smojo resumes as reviewer per [`LISTING-AGENT.md`](LISTING-AGENT.md).
6. Record what was rolled back and why in [`EVIDENCE.md`](EVIDENCE.md) and tell Justin through Smojo.

## Risks / Concerns

- Multi-buy clock (3:00 AM) precedes diagnosis; it holds until phase 21/22 moves it.
- Any protected doubt (do-not-list, backorder, operating freeze KK-0025, KK-0034, KK-0034B, KK-0054) holds.
