# KK Brain decision log — runbook

Plan: [`docs/plans/brain/05-decision-log`](../plans/brain/05-decision-log/README.md) (locks live there; this page is how to operate it). Phases: [`PHASES.md`](../plans/brain/05-decision-log/PHASES.md).

**State on 2026-12-07 (phase 10):** every file below is written and NOT APPLIED / NOT DEPLOYED. Phases 11-14 make it live.

| Piece | File |
|---|---|
| Schema (tables, RLS, views) | `supabase/migrations/20261208_brain_decisions.sql` |
| Guard, events, bell triggers, expire RPC | `supabase/migrations/20261209_brain_decisions_triggers.sql` |
| Backfill (data only, idempotent) | `supabase/migrations/20261210_brain_decisions_backfill.sql` |
| Pure logic (statuses, moves, lever map, row builders) | `supabase/functions/_shared/brainLogCore.ts` |
| Supabase helper (`insertDecision`, `ensureDecisionForNotification`, `transitionDecision`, `recordSnapshot`) | `supabase/functions/_shared/brainLog.ts` |
| Writers | `supabase/functions/brain-ebay-pulse/index.ts` (`mode:"store"`), `supabase/functions/brain-safe-act/index.ts` (confirm / undo) |
| Node self-test (pure logic) | `scripts/brain/brain-log-selftest.mjs` |
| SQL self-test / drift checks / rollback | `scripts/supabase/brain-decisions-selftest.sql`, `-check.sql`, `-rollback.sql` |

## Tables

- `brain_decisions` — one row per proposal lifecycle (a Pulse bell item and every act on it). Key columns: `status`, `status_note`, `actor` (`pulse`, `safe-act`, `backfill`, `owner`), `sku`, `lever`, `issue_key` (pulse item id, no date), `dedupe_key` (unique; equals the bell key), `notification_id`, `metrics_before` / `metrics_after`, `policy_flags`, `usage_class` (`light` / `heavy`), `is_test`, `decided_at`, `decided_by`.
- `brain_decision_events` — append-only history (`from_status`, `to_status`, `by_user`, `note`). The guard trigger writes one row per insert and per status change. Nobody but service role can update or delete it.
- `brain_metric_snapshots` — two rows per safe-act confirm line: `act_before` (pre-write live read) and `act_after` (post-write read; `source` `live_read`, `patch_ok`, or `read_failed`).
- Links: nullable `decision_id` on `brain_notifications` (bell) and `brain_act_log` (one decision, many act rows).

RLS on all three: admin read via `is_admin()`, service role all, anon and public revoked, authenticated SELECT only.

## The eight statuses and legal moves

| From | Legal moves | Meaning |
|---|---|---|
| `proposed` | `approved`, `dismissed`, `expired` | Pulse (or backfill) suggested it; nobody has acted |
| `approved` | `acted`, `failed`, `inconclusive` | Owner clicked Act link, or safe-act confirm started |
| `acted` | `reverted`, `inconclusive` | Write landed and was verified (read-back or PATCH success) |
| `failed` | `approved`, `inconclusive` | Write did not land, read-back mismatched, or nothing was written; a retry is legal |
| `reverted` | `approved` | Every applied act row was undone |
| `dismissed` | — terminal | Owner said no on the bell |
| `expired` | — terminal | Still `proposed` after 14 days |
| `inconclusive` | — terminal | Could not tell (read-back failed and PATCH errored, or reconciled by hand) |

The DB guard (`brain_decisions_guard`) rejects every other move and writes no event for it. It sets `updated_at`, and `decided_at` on the first move past `proposed`. Helpers check `canMove` before trying.

**`acted` means verified** (Justin, option b, 2026-12-07): after each write safe-act makes one read-only eBay offer GET. Read-back = target → `acted`, `verify_source: recheck`. Read fails but PATCH succeeded → `acted`, `verify_source: patch_ok`. Read fails and PATCH errored → `inconclusive`. Read-back ≠ target → `failed` with observed vs target in `status_note`.

## How an admin reads it

Both views are `security_invoker`, so they show rows only to an admin (table RLS) and nothing to anon. Both exclude `is_test` rows.

```sql
-- Last 90 days, with repeat_days = distinct days the same issue_key + sku showed up in the prior 30 days
select ts, status, sku, lever, issue_key, repeat_days, status_note
from public.v_brain_decisions_recent
order by ts desc
limit 50;

-- What is still open (proposed or approved), oldest first
select days_open, status, sku, lever, issue_key, proposal
from public.v_brain_decisions_open
order by days_open desc;

-- Full history of one decision
select ts, from_status, to_status, by_user, note
from public.brain_decision_events
where decision_id = '<id>'
order by ts;
```

A high `repeat_days` means a condition keeps coming back (for example KK-0002 over-qty on 12-05, 12-06, 12-07): fix the cause, not the row.

## How the bell moves a decision

The bell writes `dismissed_at` / `acted_at` straight from the browser (`js/shared/adminNav.js` `mark`), so triggers on `brain_notifications` do the logging, with no function in the path:

- `dismissed_at` null → set: `proposed → dismissed` (note `owner_dismiss`).
- `acted_at` null → set: `proposed → approved` (note `owner_act_link`). Clicking Act means the owner took it up; the outcome stays open until something verifies it.
- Both are no-ops once the decision is past `proposed` (safe-act confirm also sets `acted_at`, after it has already moved the decision).
- The triggers are `SECURITY DEFINER`, `search_path = public`, and never raise: a logging fault becomes a warning, never a blocked dismiss.
- An AFTER INSERT trigger on the bell sets `brain_decisions.notification_id` when the bell row carries a `decision_id`.

**Window to avoid:** between phase 11 (triggers live) and phase 13 (new safe-act deployed), a real act would be logged only by the trigger as `owner_act_link`. Do not run live acts in that window.

## Fail open vs fail closed

| Path | Mode | What happens on a decision-log error |
|---|---|---|
| Pulse `mode:"store"` (proposals) | **Fail open** | The bell row is still stored with `decision_id` null; the JSON returns `decision_errors`; the next store run links it. A log outage never silences a stock alert. |
| Pulse expiry RPC | Fail open | Error logged as `expire_error`; store still ok. |
| Safe-act confirm (marketplace write) | **Fail closed** | If no decision can be found or created, or it cannot move to `approved`, confirm refuses `decision_unavailable` and never calls eBay. |
| Safe-act undo bookkeeping | Fail open | The restore already happened; errors come back in `decision_error`. |
| `preview` / `dry_run` | — | Write no decision (`dry_run` reports `would_log`). |

## Idempotency and expiry

- `dedupe_key` is a non-partial unique index and equals the bell key (`<created_for_date>:<item id>`). Pulse, safe-act and backfill all use it, so one bell item never gets two decisions. A second `mode:"store"` run adds zero.
- Non-pulse writers use `<plan-slug>:<their natural id>` and must create rows with `insertDecision`, never a direct insert.
- Every daily store run calls `brain_expire_open_decisions(today_ET, today_issue_keys, p_apply_cleared => false)`: `proposed` rows older than 14 days become `expired`. It never touches `approved` or `is_test` rows, and does not run after a sensor error or in preview / dry_run. The "condition cleared" rule is built but OFF until a plan adds a real per-sensor health flag. The RPC is service role only.

## Backfill rules (`20261210`)

- Only rows with `decision_id` null; re-running adds zero rows. `ts` copies the source `created_at` (never `now()`); `decided_at` comes from the source time. `actor = backfill`, `usage_class = light`.
- Bell → `proposed`; dismissed → `dismissed`; `acted_at` with no act rows → `approved`.
- Act rows link through `notification_id`: any `applied` → `acted`; all applied undone → `reverted`; only `failed` → `failed` (via `proposed → approved → failed`, two events). Act evidence beats a dismiss. `previewed` rows are skipped. Act rows with no `notification_id` stay unlinked (the check SQL shows them).
- Events are inserted through the guard, not around it.
- **`is_test`**: true when the bell `dedupe_key` contains `smoke` (for example `2026-12-07-smoke:stock-over-live-KK-0002`, row `0abfed56-…`).
- **`policy_flags.needs_reconcile`**: set when an act `error` contains `no_op` or `matched` (eBay writes can lie). Phase 12 sets the known row `f034e9c2-…` to `inconclusive` with note `landed; mis-logged before 2026-12-07 safe-act fix`, and gives every other flagged row a note after a read-only cache comparison.

## Readers must filter `NOT is_test`

The views already do. Any direct table read must add `where not is_test`. Required for **plan 06** (Pulse learning), **plan 07** (experiments / baselines) and **plan 39**, and good practice everywhere. Plan 09 caps count `brain_act_log`, not decisions.

## Tests and checks

**Node self-test (pure logic, any time):**

```powershell
node scripts/brain/brain-log-selftest.mjs   # exit 0 = pass (Node 24 runs .ts without a build)
```

**SQL self-test** (after 20261208 + 20261209 are applied; SQL editor / postgres role): run `scripts/supabase/brain-decisions-selftest.sql`. The pass result is an **error** whose message is exactly `brain_decisions_selftest_passed`; everything it wrote rolls back. Any message starting `brain_decisions_selftest_FAILED:` is a failure. It checks bell linking, one event per move, dismiss / act-link moves, guard rejection, duplicate `dedupe_key` ignored, expiry skipping test rows, and anon denied on tables, views and the RPC.

**Drift checks** (SELECT-only, safe any time after phase 12): run each labelled query in `scripts/supabase/brain-decisions-check.sql` on its own.

| Check | Expected |
|---|---|
| 1 decisions by status / is_test | Informational: only the eight statuses; test rows are smoke / self-test only |
| 2 bell rows with null decision_id | 0 |
| 3 act rows (not previewed) with null decision_id | 0 |
| 4 `acted` with no applied act row | 0 |
| 5 applied act row whose decision is not acted / reverted | 0 (or carries a reconcile note) |
| 6 needs_reconcile list | Informational; rows with no note must be 0 |
| 7 proposed with no bell row, older than 1 hour | 0 |
| 8 proposed older than 14 days | 0 |

A non-zero drift check after phase 12 or 14 is a stop rule.

## Rollback

`scripts/supabase/brain-decisions-rollback.sql` undoes 20261210 / 20261209 / 20261208 in reverse order inside one transaction: triggers, functions (RPC and trigger functions), views, the `decision_id` columns and indexes on `brain_act_log` and `brain_notifications`, then `brain_metric_snapshots`, `brain_decision_events`, `brain_decisions`. Every DROP is `IF EXISTS`, so it re-runs clean.

- **Keeps:** every bell (`brain_notifications`) and act-log (`brain_act_log`) row; only their added `decision_id` column goes.
- **Loses:** all decisions, events and snapshots.
- Run it only when Justin asks, or by Auto in phase 11 if the schema is half-applied and unusable. After a rollback, redeploy the previous brain-ebay-pulse and brain-safe-act versions (phase 13 records them in the plan README), because the new code expects the tables.

## Who runs the live steps

Phases 1-10 are files only (Smojo, chained by `scripts/kk-crew-dispatch/next.ps1`). **Phases 11-14 are run by Cursor Auto under Justin's standing go (2026-12-07), with no per-step approval:** 11 apply schema + triggers + SQL self-test; 12 apply backfill + reconcile; 13 deploy brain-ebay-pulse and brain-safe-act (`--no-verify-jwt`, auth in code, 401 check); 14 live evidence and the KK-0002-GREEN smoke repeat into `EVIDENCE.md`. Auto stops only on the README stop rules (self-test message missing, non-zero drift check, failed 401 check, GREEN not back at qty 0). Workers never apply, deploy, or call a marketplace.
