# KK Brain — decision log

**Goal:** Give every Pulse proposal and every safe act one lifecycle row in `brain_decisions`, with an append-only event history, real before/after numbers for acts, and a link back to the bell and the act log.

**Done when:** `brain_decisions`, `brain_decision_events` and `brain_metric_snapshots` are live with admin-only read RLS; the DB guard rejects an illegal status jump and writes an event for every status change; dismissing or opening a bell item moves its decision (`dismissed` / `approved`) with no function in the path; every backfilled bell row and every non-`previewed` act row has `decision_id`; new `mode:"store"` runs write decisions idempotently (a second run adds zero) and new safe-act confirms refuse unless a decision exists; `preview` and `dry_run` write no decision; the self-test SQL passes on live; `v_brain_decisions_recent` and `v_brain_decisions_open` return rows for an admin and nothing for anon; unauthenticated calls to the redeployed functions return 401; one real confirm + undo (repeat of the plan 04 KK-0002-GREEN smoke) shows `proposed → approved → acted → reverted` in the events table.

**Status:** Done (2026-12-07 - live: 36 real decisions backfilled, bell dismiss/act triggers, idempotent store, safe-act confirm + undo verified on KK-0002-GREEN; see EVIDENCE.md)

**Auto-chain:** on

**Gated phases:** 11, 12, 13, 14

**Standing go (Justin, 2026-12-07):** run this plan end to end with no further permission. Workers (Smojo) chain phases 1-10 through `next.ps1`. Gated phases 11-14 are not for workers: Cursor Auto runs them as soon as phase 10 is Done, under this standing go, and stops only on a failed exit check (see How to execute). Auto-chain stays on; no phase flips it off.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · act log [`../../../supabase/migrations/20261117_brain_act_log.sql`](../../../supabase/migrations/20261117_brain_act_log.sql) · bell [`../../../supabase/migrations/20261116_brain_notifications.sql`](../../../supabase/migrations/20261116_brain_notifications.sql) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · evidence [`EVIDENCE.md`](EVIDENCE.md) · plan 04 [`../04-safe-acts/README.md`](../04-safe-acts/README.md) and [`EVIDENCE.md`](../04-safe-acts/EVIDENCE.md) · runbook [`docs/ops/brain-decision-log.md`](../../../ops/brain-decision-log.md)

## Why

ENDGAME's Remember row is one log for every proposal and act. Today the bell stores proposals on `brain_notifications` and qty acts on `brain_act_log`, and nothing joins them. Nothing records who said no, what changed when, or whether an act was verified. Plans 06, 07, 09, 10, 25, 38, 39 and 40 read this log, so its shape is the contract for the rest of the Brain.

## What the 2026-12-07 audit changed

| Gap in the first draft | Fix in this version |
|---|---|
| Status list had no "owner said no". A dismissed bell row was invisible to the log, but dismissals are the best learning signal (plans 07, 38, 39 each had to join the bell to see them). | Add statuses `dismissed`, `failed`, `expired`. Update the downstream plans that list statuses (done in this audit). |
| The bell writes `dismissed_at` / `acted_at` straight from the browser (`js/shared/adminNav.js`). No function is in that path, so a helper can never log it. | DB triggers on `brain_notifications` move the decision. No new function, no UI edit. Triggers never raise, so a logging fault cannot block a dismiss. |
| Pulse stores one bell row per item per day (`dedupe_key = <date>:<item id>`). A re-run or a retry would insert a second decision. | `dedupe_key` is unique on decisions and equals the bell key. Inserts are `ON CONFLICT DO NOTHING`. |
| A persistent condition (KK-0002 over-qty on 12-05, 12-06, 12-07) became three unrelated rows. | `issue_key` (the item id without the date) groups them; the view shows `repeat_days`. |
| "Confirm inserts a decision" would duplicate the proposal row and lose its lifecycle. | One decision per proposal lifecycle. Confirm moves the existing row. Act rows carry `decision_id` (one decision, many act rows). |
| Plain status column kept no history. | Append-only `brain_decision_events`, written by the guard trigger for every status change. Illegal jumps are rejected in the DB. |
| Backfill mapped `failed → inconclusive`. Today's data proves `failed` can be a lie: the first KK-0002-GREEN smoke landed the lower on eBay but logged `failed` (row `f034e9c2-…`). | `failed → failed` with a `needs_reconcile` flag where the error looks like a no-op; a gated reconcile phase fixes the known row. `acted` now requires a verified read-back. |
| Backfill would copy the synthetic smoke bell row `2026-12-07-smoke:stock-over-live-KK-0002` as a real proposal. | `is_test` column; backfill sets it from the key; views exclude test rows. |
| Backfill used `now()`, which would scramble time-to-decision. | `ts` copies the source `created_at`. |
| Pulse fail-closed meant a decision-log outage silences a stock alert. | Proposals fail **open** (bell still stored, `decision_id` null, healed on the next run). Marketplace writes still fail **closed**. |
| No rollback, no tests, no drift check, no soak. | Rollback SQL, a Node self-test for the pure logic, a rolled-back SQL self-test, drift checks, and a live evidence phase that re-runs the 04 smoke. |
| `brain_metric_snapshots` had no writer. | Safe-act writes two snapshot rows per act (the pre-write read plus the one post-write read-only offer GET in the `acted` means verified lock). |
| Expiry did not exist, so open proposals piled up. | Phase 8 expires aged-out and cleared proposals through an RPC (no function). |

## Not this plan

- The admin Brain page (plan 10). This plan's admin read is SQL views.
- Kill switch, caps, and `brain_settings` (plan 09).
- Scores, experiments, revive, price, ads, titles, bundles, ending listings.
- A new edge function or a new cron. Logging rides the existing pulse and safe-act calls plus DB triggers and one RPC.
- Editing `js/shared/adminNav.js` or the bell UI.
- Email send. Pulse email stays parked.
- Buyer text, names, addresses or message bodies in any decision column (plan 12 keeps drafts in its own table and links by `decision_id`).

## Decisions / Locked

Inherit ENDGAME and the foundation locks. Do not reopen them. Items marked (audit) changed from the first draft.

| Topic | Decision |
|---|---|
| Promote | Plan 04 is Done (2026-12-07). Phase 1 may mark this plan Active once the owner says promote. |
| Columns (audit) | `id`, `ts`, `actor`, `sku`, `platform`, `lever`, `proposal`, `rationale`, `status`, `status_note`, `metrics_before`, `metrics_after`, `policy_flags`, `usage_class`, `notification_id`, `dedupe_key`, `issue_key`, `is_test`, `decided_at`, `decided_by`, `updated_at`. No `act_log_id` on decisions: the link lives on `brain_act_log.decision_id`. |
| Status (audit) | `proposed`, `approved`, `acted`, `reverted`, `inconclusive`, `dismissed`, `failed`, `expired`. |
| Legal moves (audit) | `proposed → approved \| dismissed \| expired`; `approved → acted \| failed \| inconclusive`; `acted → reverted \| inconclusive`; `failed → approved \| inconclusive`; `reverted → approved`. Everything else is rejected by the DB guard. `dismissed`, `expired`, `inconclusive` are terminal. |
| `acted` means verified | After every successful write, safe-act makes **one read-only eBay offer GET** using the same read it already uses before the write (`readLiveOfferQty` or its variation equivalent). Read-back equals the target: `acted`, `metrics_after.verify_source = "recheck"`, even if the PATCH errored (eBay writes can lie; see plan 04 EVIDENCE). If the read-back call fails and the sync result is `success` (PATCH 2xx): `acted`, `verify_source = "patch_ok"`. If the read-back call fails and the PATCH also errored: `inconclusive`. If the read-back returns a mismatch (any qty ≠ target, including the old qty): `failed`, `verify_source = "recheck"`, with observed vs target in `status_note`. (Justin, 12:46 PM ET 2026-12-07, option b: one read-only check after each write, fall back to the PATCH success response.) The code has no post-write read on the success path today; phase 6 adds only this one. |
| One decision per lifecycle | A proposal and its acts are one decision. Multi-line acts (variants) are many `brain_act_log` rows with the same `decision_id`. The decision is `reverted` only when every applied row is undone; a partial undo keeps `acted` and says so in `status_note`. |
| Events (audit) | `brain_decision_events` is append-only (id, decision_id, ts, from_status, to_status, by_user, note). The guard trigger writes it on every insert and status change. No UPDATE or DELETE grant for anyone but service role, and the app never deletes. |
| Idempotency (audit) | `dedupe_key` is unique. Pulse proposals use the bell's `dedupe_key`. Act-created decisions for a bell row with none use the same key. Backfill uses the same key, so backfill, pulse and safe-act can never create two rows for one bell item. |
| Issue key (audit) | `issue_key` is the pulse item id (`payload.item_id`), no date. It groups repeats and drives expiry. |
| Link | Nullable `decision_id uuid` on `brain_notifications` and `brain_act_log`. `brain_decisions.notification_id` is a plain uuid (no FK cycle), set by an AFTER INSERT trigger on the bell. |
| Bell triggers (audit) | AFTER UPDATE on `brain_notifications`: `dismissed_at` null → set moves `proposed → dismissed`; `acted_at` null → set moves `proposed → approved` with note `owner_act_link`. Both are no-ops once the decision is past `proposed`. `SECURITY DEFINER`, fixed `search_path`, wrapped so errors become warnings. |
| Backfill | Separate migration file. Bell → `proposed` (dismissed → `dismissed`, acted with no act rows → `approved`). Act rows link to the decision of their `notification_id`: any `applied` → `acted`; all applied undone → `reverted`; only `failed` → `failed`. Skip `previewed`. `ts` = source `created_at`. `actor` = `backfill`, `usage_class` = `light`. Only rows with `decision_id` null. |
| Test data (audit) | `is_test = true` when the bell `dedupe_key` contains `smoke`. Views exclude test rows. Plans 06, 07 and 39 must filter `NOT is_test`. |
| Known bad row (audit) | Act row `f034e9c2-…` (first KK-0002-GREEN smoke) is `failed` but the lower landed. The reconcile step (phase 12) sets its decision `inconclusive` with `status_note = 'landed; mis-logged before 2026-12-07 safe-act fix'`. Backfill flags any act row whose error contains `no_op` or `matched` as `needs_reconcile`. |
| Metrics (audit) | Pulse proposals store only `{severity, item_id}` in `metrics_before`: the sensors emit text, not numbers, so the log does not invent any. Acts store `{ebay_qty, sellable_qty}` before and `{ebay_qty, verify_source, read_at}` after (`verify_source` is `recheck` or `patch_ok`; omit it when status is `inconclusive` because the read failed). The only new eBay call is the one read-only post-write offer GET above. Do not invent CTR, impressions, or per-SKU profit. |
| Snapshots (audit) | Safe-act writes two `brain_metric_snapshots` rows per confirm line (`window_label` `act_before`, `act_after`; `source` is `live_read` when `verify_source=recheck`, and `patch_ok` when the post-write read failed and the PATCH success response was used). Plan 07 adds baseline windows later. |
| Fail mode (audit) | **Marketplace writes fail closed:** safe-act confirm refuses if it cannot find or create the decision. **Proposals fail open:** if the decision insert fails during `mode:"store"`, the bell row is still stored, `decision_id` stays null, and the next run links it. `preview` and `dry_run` insert nothing. |
| Helper | `_shared/brainLogCore.ts` (pure: statuses, legal moves, lever map, issue key, row builders; no imports) and `_shared/brainLog.ts` (Supabase calls). `usage_class` is required: `light` or `heavy`. Pulse proposals and qty acts are **light**. Exports: `insertDecision`, `ensureDecisionForNotification`, `transitionDecision`, `recordSnapshot`. |
| Actor | Text, not a check. Vocabulary now: `pulse`, `safe-act`, `backfill`, `owner` (bell triggers). |
| Expiry (audit) | RPC `brain_expire_open_decisions` (service role only) expires `proposed` rows older than 14 days, and nothing else for now. The "condition cleared" rule stays built but off (`p_apply_cleared = false`): the pulse package has no per-sensor health flag, so a quiet sensor cannot be told from a broken one (Phase 1 finding 4). A later plan that adds a real health flag may turn it on. |
| Read | Views `v_brain_decisions_recent` (last 90 days, excludes test rows, includes `repeat_days`) and `v_brain_decisions_open` (`proposed` and `approved`, with `days_open`). Both `security_invoker = true`. No new function. |
| RLS | Copy `20261117_brain_act_log.sql`: RLS on, admin read via `COALESCE(public.is_admin(), false)`, service role all, revoke anon and public, grant authenticated SELECT only. Applies to all three new tables. |
| Rollback (audit) | `scripts/supabase/brain-decisions-rollback.sql` drops triggers, views, new columns and the three tables in reverse order. Original bell and act-log data is untouched. Not run unless the owner asks. |
| Profit | This plan does not compute profit. Orders-page profit (`v_order_summary_plus`) stays the profit SOT. |
| Writes | No eBay, Amazon, or other marketplace calls from workers. Gated phase 14 repeats the plan 04 smoke on KK-0002-GREEN under the standing go. End-listing stays human. |

## Downstream contract (other plans read these)

- Statuses are the eight above. Plans 38 and 39 had listed five plus "dismissed bell rows" from `brain_notifications`; both now read `dismissed` from here (edited in this audit). Plan 07's experiment `outcome` is a separate column and is unchanged.
- Always filter `NOT is_test`. Views already do; direct table readers must.
- Plan 09 caps count `brain_act_log`, not decisions.
- Plans 12, 19, 29 keep their own `decision_id` columns pointing at `brain_decisions.id`. Create the decision with `insertDecision`; do not insert into the table directly.
- `dedupe_key` for non-pulse writers: `<plan-slug>:<their natural id>`.

## Grounded now (phase 1 re-checks)

- `brain_decisions`, `brain_decision_events` and `brain_metric_snapshots` are not in `supabase/migrations` or function code. Latest migration prefix in the repo is `20261117`.
- `brain_notifications` has `dedupe_key` (unique), `theme`, `sku`, `propose`, `payload` (`item_id`, `propose_only`, `generated_at`), `dismissed_at`, `acted_at`. The bell sets `dismissed_at` / `acted_at` from the browser (`js/shared/adminNav.js`, function `mark`). No `decision_id`.
- `brain_act_log` has `notification_id`, `act_type`, `sku`, `before_qty`, `after_qty`, `sync_run_id`, `status` (`previewed` / `applied` / `failed` / `undone`), `undo_of`, `error`, `created_by`. No `decision_id`.
- Pulse `mode:"store"` upserts bell rows with `ignoreDuplicates` in `supabase/functions/brain-ebay-pulse/index.ts` and only returns the keys it newly wrote. Safe-act inserts `brain_act_log` rows in `supabase/functions/brain-safe-act/index.ts` and, since 2026-12-07, logs a patch that errored but verified as `applied`.
- Live data has at least one known bad act row (`f034e9c2-…`) and one synthetic bell row (`0abfed56-…`, key `2026-12-07-smoke:stock-over-live-KK-0002`). See plan 04 EVIDENCE phase 7.
- `config.toml` has 17 `[functions.` entries; the deployed-function count is at the project cap (402 on 2026-12-05). Do not add a function. Edge-function folders under `supabase/functions` (non-`_`): 101.
- There is no Deno install and no edge-function test suite here. Node 24 runs `.ts` files without a build, so pure logic is tested with `node scripts/brain/brain-log-selftest.mjs`.
- Listing health reports no first-party CTR table. `v_ebay_product_recent_sales` exposes qty and prices, not profit and not impressions.

## Constraints

- Files this plan touches: `supabase/functions/brain-ebay-pulse/index.ts`, `supabase/functions/brain-safe-act/index.ts`, new `supabase/functions/_shared/brainLogCore.ts` and `brainLog.ts`, three new migrations, `scripts/supabase/brain-decisions-*.sql`, `scripts/brain/brain-log-selftest.mjs`, `docs/ops/brain-decision-log.md`. It does not touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, `ebay-manage-ads`, or `sync-ebay-inventory-quantity`.
- Three migration files, suggested names `20261208_brain_decisions.sql` (tables, RLS, views), `20261209_brain_decisions_triggers.sql` (guard, events, bell triggers, expire RPC), `20261210_brain_decisions_backfill.sql` (data only). Phase 1 confirms the prefixes are free.
- Safe-act and pulse hot files stay `solo` against other plans. Within this plan they are separate files, so phases 6 and 7 can run side by side.
- Workers write files only through phase 10. Phases 11-14 are run by Cursor Auto under the standing go. Workers never apply, deploy, or call a marketplace.

## Security and apply callouts

- **RLS:** every new table is RLS-on, admin read only, no anon grant. The two bell triggers and the expire RPC are `SECURITY DEFINER` with `SET search_path = public`, and the RPC is executable by `service_role` only (`REVOKE ... FROM PUBLIC, anon, authenticated`).
- **Apply order (gated):** schema → triggers → self-test → backfill → deploy → evidence. Backfill is last because it needs the triggers' guard in place. Deploy comes after backfill so no new row can race it.
- **Live risk:** the safe-act edit is the dangerous one. A bug in fail-closed logic could block every act. Phase 14 re-runs a real confirm and undo to prove it. No eBay write happens anywhere else in this plan.
- **Evidence gate:** Done only when the phase 14 queries and the self-test output are recorded in `EVIDENCE.md` and the downstream plan edits are in place.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Backfill `previewed` act rows? | No. Skip them. |
| Purge or archive old decisions in this plan? | No. Keep every row. |
| Should a human click on the bell Act link count as `approved`? | Yes. It means the owner took it up; the outcome stays unknown until something verifies it. |
| Expire proposals older than 14 days? | Yes (phase 8). |

Both defaults stand (owner said run it without asking).

## Parallel chats

Up to three chats in waves 3 and 4 (see PHASES). Do not run this plan beside 06 or any other plan editing `brain-ebay-pulse` or `brain-safe-act`. 06 depends on this plan being Done.

```text
OK:   wave 3: phases 3 + 4 + 5 together
OK:   wave 4: phases 6 + 7 + 9 together
NOT:  this plan beside 06; two chats on brain-safe-act or on brain-ebay-pulse
```

## How to execute

1. Plan 04 is Done and **Auto-chain** is on by owner order (2026-12-07). Phase 1 promotes the plan and leaves Auto-chain on.
2. Chat slug: `Do KK brain/decision-log phase N`. One phase per chat.
3. Phases 1-10 write docs, SQL, and code only (Smojo, chained by `next.ps1`).
4. Phases 11 (apply schema + triggers), 12 (backfill + reconcile), 13 (deploy pulse and safe-act), 14 (live evidence + smoke repeat) are run by Cursor Auto under the standing go, in order, right after phase 10 is Done. No per-step approval.
5. Stop rules (the only reasons to pause): the self-test does not print `brain_decisions_selftest_passed`; a drift check is non-zero after phase 12 or 14; a 401 check fails; KK-0002-GREEN cannot be returned to qty 0. On a stop, Auto applies the fix if it is inside this plan, else records the blocker in EVIDENCE.md, sets the phase `Blocked (reason)`, and tells Justin. Rollback SQL runs automatically only if the schema is half-applied and unusable.
6. Close (15) marks this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row Done.


## Phase 1 findings (2026-12-07, Smojo)

**Result: resolved 12:46 PM ET 2026-12-07.** Smojo stopped for one lock conflict (conflict 1 below). A later run then marked phase 1 Done and rewrote the `acted` means verified, Metrics, and Snapshots locks as option (b), attributing that choice to a "standing go" / Cursor Auto. Justin had not answered yet. At 12:46 PM ET on 2026-12-07 Justin chose option (b): after each successful write, allow **one** read-only eBay offer GET; `acted` with `verify_source=recheck` when the read-back matches the target; if that read-back call fails, `acted` with `verify_source=patch_ok` (treat the PATCH success response as verified); if the read-back returns a mismatch, `failed`. The locks and the phase 6 text now match that answer. Phase 14's `proposed → approved → acted → reverted` smoke is achievable on a matching (or patch_ok fallback) verify. Original findings kept below for the record.

### Conflict for the owner (blocking)

1. **`acted` means verified vs. no extra eBay call.** The "acted means verified" lock says a decision becomes `acted` only when the post-write read-back equals the target, and the Metrics/Snapshots locks say the after values (`{ebay_qty, verified, read_at}`, snapshot `act_after` source `sync_recheck`) come "from reads the act already does". Phase 6 also forbids adding an eBay call. In the code there is **no post-write read on the normal success path**:
   - `brain-safe-act` confirm does one live read **before** the write (`readLiveOfferQty`, used as `before_qty`) and none after.
   - `_shared/inventoryEbaySyncUtils.ts` only re-reads eBay (`validateOfferActive`) when the PATCH **errors** (`live_already_matched_after_error`). A PATCH that succeeds returns `status: "success"` with eBay's `responseRef` and no read-back; the variation path behaves the same way.
   - So under the lock as written, every ordinary successful lower would be `inconclusive`, never `acted`, and phase 14's expected `proposed → approved → acted → reverted` could not happen.
   - Options for the owner (pick one, then the README lock is edited to match): (a) treat a sync `success` (PATCH 2xx) as verified and record `verified: "patch_ok"` vs `"recheck"` in `metrics_after`; (b) allow one read-only offer GET after the write in phase 6 (one extra eBay read per line, no write); (c) keep the lock and accept `inconclusive` for normal successes (not recommended: undo/`reverted` and plan 07 lose their signal). Smojo's recommendation: (b) for stock acts (cheap, read-only, and it is what makes `acted` honest), with (a) as the fallback if the read fails.

**Owner answer (Justin, 12:46 PM ET 2026-12-07):** option (b), with (a) as the fallback when the post-write read-back call fails. A mismatch on read-back is `failed` (not `inconclusive`). See the resolved note above; the locks now match this answer.

### Non-blocking notes (no lock change needed, phases should know)

2. **`acted_at` has two writers.** The browser bell `mark(id, field)` in `js/shared/adminNav.js` (around line 349) sets `dismissed_at` or `acted_at` directly on `brain_notifications` (no function in the path). **`brain-safe-act` confirm also sets `acted_at`** (service role, around line 1029) when at least one line is applied. After phase 6 the decision is already past `proposed` when that update runs, so the `owner_act_link` trigger no-ops as the lock says. Between phases 11 and 13 (triggers live, old safe-act still deployed) a real act would be logged by the trigger as `proposed → approved` with note `owner_act_link` and null `decided_by`; avoid live acts in that window or note it in phase 12.
3. **Multi-line confirm.** `buildLines` returns one line per active variant; confirm acts on the `kind: "act"` lines in order, one sync call per variant, and inserts **one `brain_act_log` row per line** (`applied` or `failed`; a `no_op` outcome is logged as `failed` with `error` starting `no_op:`). It stops after the first failed line. Preview inserts one `previewed` row per would-act line. The daily cap (10) counts applied + undone rows. `syncContext` today is `{triggerSource: "brain_safe_act", triggerReferenceType: "brain_notification", triggerReferenceId: notificationId}`.
4. **Per-sensor health flag: none.** `PulsePackage` is `{generatedAtIso, timezone, items, actionable}` with no health field. `runAllSensors` is a `Promise.all` with no catch, so a sensor that throws (stock, listing_health, revive, do-not-list lookup) fails the whole run with `sensors_failed` before store. Other sensors swallow read errors and emit an `info` "...-gap" item (`multi-buy-gap`, `soft-profit-gap`, `velocity-gap`), and multi-buy can return `[]` when orders are missing. That is not a trustworthy health signal. **Phase 8 must pass `p_apply_cleared = false`** (age rule only) unless a later plan adds a real flag (sensor edits are out of scope here).
5. **Real columns.** `brain_notifications`: `id, dedupe_key (unique), theme, severity, sku, title, detail, propose, payload, created_for_date (date, not null), created_at, dismissed_at, acted_at`; payload carries `item_id, propose_only, generated_at`; `dedupe_key = <created_for_date>:<item id>`. `brain_act_log`: `id, notification_id, act_type, product_id, variant_id, sku, before_qty, after_qty, sync_run_id, status (previewed|applied|failed|undone), undo_of, error, created_at, created_by`. Neither has `decision_id`. The README "Grounded now" list omits `severity`, `title`, `detail`, `created_for_date`, `product_id`, `variant_id`; the backfill lock's use of `title`/`detail` is valid.
6. **Pulse store.** `mode:"store"` upserts with `onConflict: "dedupe_key", ignoreDuplicates: true` and returns counts (`row_count, written, skipped_existing`), not the key list; `dry_run` reads existing keys and returns `would_write` and `already_stored`.
7. **Counts and prefixes.** `supabase/config.toml` has **17** `[functions.` entries; **101** non-`_` folders under `supabase/functions`. Latest migration is `20261117_brain_act_log.sql`; prefixes **20261208, 20261209, 20261210 are unused**.
8. **Known rows.** Plan 04 EVIDENCE confirms act row `f034e9c2-…` (logged `failed`, `no_op`, lower landed) and synthetic bell row `0abfed56-…` (`2026-12-07-smoke:stock-over-live-KK-0002`).

**Next:** chain continues from phase 2. Auto-chain stays on. Additional facts for later phases: `brain_notifications` also has `severity`, `title`, `detail`, `created_for_date`; `brain_act_log` also has `product_id`, `variant_id`; confirm stops after the first failed line; `acted_at` is also set by safe-act confirm (service role), so avoid live acts between phases 11 and 13.

## Phase 4 notes (backfill)

- **Lever map** (phase 5 `leverForTheme` must mirror): `stock_sync` qty, `multi_buy` promo, `listing_health` listing, `ads` ads, `soft_profit` price, `velocity` price, `revive` relist, `support` support, `gates` gates, anything else `other`.
- **Act evidence beats a dismiss.** A dismissed bell row with applied or failed act rows follows the act path (`dismissed` is terminal, so it could not later move to `approved`).
- **Failed path** is `proposed` → `approved` → `failed` (two events), since `proposed` → `failed` is not a legal move.
- `decided_at` is set from the source time (`dismissed_at`, first act row, or `acted_at`) so the guard does not stamp the apply time. Act rows with a null `notification_id` cannot be linked and stay unlinked (phase 9/12 check SQL will show them).

## Phase 6 notes (safe-act wiring, 2026-12-07, Smojo)

- File: `supabase/functions/brain-safe-act/index.ts` only (not deployed). `deno check` shows no errors in brain-safe-act, brainLog.ts or brainLogCore.ts; the 76 errors it prints are all pre-existing in other `_shared` files and identical before and after this change.
- **Fail closed:** confirm resolves the decision after every other refusal and after the eBay token, before any eBay read: bell `decision_id`, else `ensureDecisionForNotification`. If that throws, the decision status cannot move to approved (dismissed, expired, inconclusive, acted), or the move to `approved` fails, it refuses `decision_unavailable` and the qty path is never called. Preview and all earlier refusals write no decision.
- `approved` is set before the first qty call (`failed`/`reverted` -> `approved` retry is legal; already `approved` is left alone). Every `brain_act_log` row written by confirm and undo carries `decision_id`.
- Post-write: one `readLiveOfferQty` GET per line whose sync call may have written (skipped when the sync reports live patch off / dry run / preview). Per line: read-back = target -> recheck (an errored patch whose read-back shows the target is logged `applied`, as plan 04 EVIDENCE allows); read-back != target -> mismatch (stops further lines); read failed + sync success -> patch_ok; read failed + patch errored -> inconclusive. Decision: any mismatch -> `failed`; else any inconclusive -> `inconclusive`; else -> `acted` with `verify_source` `recheck` when every line read back, else `patch_ok`. No write attempted at all (no_op, pre-write read failed, patch off) -> `failed` with `no write: ...` so a retry is legal. Lines not attempted are appended to `status_note` as `partial: ...`.
- Metrics: `metrics_before` keeps the proposal's `{severity, item_id}` and adds `{ebay_qty, sellable_qty}`; `metrics_after` is `{ebay_qty, verify_source, read_at}` (no `verify_source` when inconclusive). Multi-line acts set the scalars to null and add a `lines` array. Note: `buildActMetrics` in brainLogCore.ts now uses `verify_source` (`recheck` | `patch_ok`, omitted when inconclusive) to match this lock; safe-act still builds the keys itself and does not call it.
- Snapshots: two rows per written line, `act_before` (source `live_read`, the pre-write read) and `act_after` (source `live_read` for recheck and mismatch, `patch_ok` for patch_ok, `read_failed` for inconclusive). Best-effort after the write; errors come back in `decision_errors`.
- Sync trace: `syncContext.orchestrationId = "brain_decision:<id>"` (the sync function already stores `orchestration_id` on the run; the sync function itself is unchanged).
- Undo: the undo row carries the original's `decision_id`. After the original is marked undone, `acted -> reverted` only when no `applied` `ebay_qty_lower` row of that decision is left; otherwise it stays `acted` and `status_note` says `partial undo: ...`. A decision that is not `acted` is left as is. Undo bookkeeping errors are returned, not thrown (the restore already happened).
- Responses: confirm adds `decision_id`, `decision_status`, `decision_note`, `decision_errors` and a per-line `verify`; undo adds `decision_id`, `decision_status`, `decision_note`, `decision_error`.
- `decision_unavailable` added to the plan 04 README refusal list. Plan 04 eligibility rules, the daily cap, the do-not-list check and lower-only are unchanged.

## Dedupe key index (Justin, 12:53 PM ET 2026-12-07)

The phase 2 file originally created a **partial** unique index (`WHERE dedupe_key IS NOT NULL`). PostgREST `upsert(..., { onConflict: "dedupe_key" })` emits `ON CONFLICT (dedupe_key)` with no predicate, which Postgres rejects against a partial index (42P10). Phase 5's `insertDecision` worked around that with an extra insert + 23505 lookup.

**Owner answer (Justin, 12:53 PM ET 2026-12-07):** option 2 — make `brain_decisions_dedupe_key_uidx` a **non-partial** unique index in `supabase/migrations/20261208_brain_decisions.sql` (still NOT APPLIED). NULLs stay allowed because Postgres unique treats NULLs as distinct. The migration drops and recreates the index so a re-run upgrades an earlier partial version of the same name. The phase 4 backfill `ON CONFLICT` clause dropped its `WHERE dedupe_key IS NOT NULL` predicate to match. Phase 3 triggers are unchanged and still work with this index.

`insertDecision` is now a plain upsert on `dedupe_key` (`ignoreDuplicates`); the 42P10 fallback is gone. A lookup remains only when the upsert writes nothing, so the existing row's id is returned. Rows with a null `dedupe_key` still insert normally (no conflict target).

Phase 7's pulse `mode:"store"` already bulk-upserts decisions with `onConflict: "dedupe_key"` + `ignoreDuplicates`, and on 42P10 falls back to `insertDecision`. With the non-partial index the bulk path should just work. That file was left alone (phase 7 finished it around 12:53 PM ET; it was also touched later around 12:57 PM ET). The 42P10 fallback can stay as belt-and-suspenders. `insertDecision`'s return shape (`{ id, created }`) is unchanged, so the fallback call stays compatible.
