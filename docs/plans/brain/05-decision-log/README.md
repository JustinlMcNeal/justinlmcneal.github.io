# KK Brain — decision log

**Goal:** Give every Pulse proposal and safe act one row in `brain_decisions`, with metric snapshots and a link back to the bell and the act log.

**Done when:** `brain_decisions` and `brain_metric_snapshots` are live with admin-only read RLS; each backfilled `brain_notifications` row and each backfilled `brain_act_log` row (except `previewed`) has `decision_id` set; new `mode:"store"` runs and new safe-act confirms write through `_shared/brainLog.ts`; `preview` and `dry_run` write no decision; an admin `SELECT` on `v_brain_decisions_recent` returns rows; unauthenticated calls to the redeployed functions return 401.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 8, 9, 10

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · act log [`../../../supabase/migrations/20261117_brain_act_log.sql`](../../../supabase/migrations/20261117_brain_act_log.sql) · bell [`../../../supabase/migrations/20261116_brain_notifications.sql`](../../../supabase/migrations/20261116_brain_notifications.sql) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · plan 04 [`../04-safe-acts/README.md`](../04-safe-acts/README.md)

## Why

ENDGAME's Remember row is one log for every proposal and act. Today the bell stores proposals on `brain_notifications` and qty acts on `brain_act_log`. Nothing joins them, and nothing records a lever, a rationale, or before/after metrics. Plans 06 and later are specified to write here.

## Not this plan

- The admin Brain page (plan 10). This plan's admin read is a SQL view.
- Kill switch, caps, and `brain_settings` (plan 09). Those tables do not exist yet.
- Scores, experiments, revive, price, ads, titles, bundles, ending listings.
- A new edge function or a new cron. Logging rides the existing pulse and safe-act calls.
- Email send. Pulse email stays parked.

## Decisions / Locked

Inherit ENDGAME and the foundation locks. Do not reopen them.

| Topic | Decision |
|---|---|
| Promote | Plan 04 must show Status Done before phase 1 marks this plan Active. On 2026-12-05, 04 is Active (live smoke and close still open). |
| Columns | `id`, `ts`, `actor`, `sku`, `platform`, `lever`, `proposal`, `rationale`, `status`, `metrics_before`, `metrics_after`, `policy_flags`, `usage_class`. |
| Status | Check constraint: `proposed`, `approved`, `acted`, `reverted`, `inconclusive`. |
| Actor | Text, not a check, so later plans can add actors. Vocabulary now: `pulse`, `safe-act`, `backfill`. |
| Link | Add nullable `decision_id uuid` on `brain_notifications` and `brain_act_log`. The decision row stores `notification_id` and `act_log_id` as plain uuids (no FK cycle). |
| Backfill | Notifications become `proposed`. Act rows: `applied` -> `acted`, `undone` -> `reverted`, `failed` -> `inconclusive`. Skip `previewed`. Only rows where `decision_id` is null. |
| Snapshots | `brain_metric_snapshots` is jsonb plus `source`. Do not invent CTR, impressions, or per-SKU profit columns. Those sources are missing (see Grounded now). |
| Helper | New `_shared/brainLog.ts`. `usage_class` is required: `light` or `heavy`. Pulse proposals and qty acts are **light**. |
| Read | View `v_brain_decisions_recent` with `security_invoker = true`. No new function. The 2026-12-05 function-count 402 is why. |
| Fail closed | If the decision insert fails, `mode:"store"` does not upsert bell rows and safe-act confirm does not call the qty sync. `preview` and `dry_run` insert nothing. |
| RLS | Copy `20261117_brain_act_log.sql`: RLS on, admin read via `COALESCE(public.is_admin(), false)`, service role all, revoke anon and public, grant authenticated SELECT only. |
| Profit | This plan does not compute profit. Orders-page profit (`v_order_summary_plus`) stays the profit SOT. |
| Writes | No eBay, Amazon, or other marketplace calls. End-listing stays human. |

## Grounded now (phase 1 re-checks)

- `brain_decisions` and `brain_metric_snapshots` are not in `supabase/migrations` or function code.
- `brain_notifications` columns are in `20261116_brain_notifications.sql` (includes `dedupe_key`, `theme`, `sku`, `propose`, `payload`, `acted_at`). No `decision_id`.
- `brain_act_log` columns are in `20261117_brain_act_log.sql`. Status check is `previewed` / `applied` / `failed` / `undone`. Plan 04 phase 6 says the table was applied; phase 7 smoke is still open.
- Pulse `mode:"store"` upserts `brain_notifications` in `supabase/functions/brain-ebay-pulse/index.ts`. Safe-act inserts `brain_act_log` in `supabase/functions/brain-safe-act/index.ts`.
- `config.toml` has 17 `[functions.` entries, including `brain-ebay-pulse` and `brain-safe-act`, both `verify_jwt = false` with auth in code. Do not add a function.
- Listing health already reports no first-party CTR table. `v_ebay_product_recent_sales` (migration `20260512`) exposes qty and prices, not profit and not impressions.

## Constraints

- Shared files this plan touches: `supabase/functions/brain-ebay-pulse/index.ts`, `supabase/functions/brain-safe-act/index.ts`, and new `supabase/functions/_shared/brainLog.ts`. It does not touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.
- One migration file. Suggested name `supabase/migrations/20261218_brain_decisions.sql`. Phase 1 confirms that prefix is unused (latest in repo now: `20261117`).
- Workers write files only through phase 7. Phases 8-10 are Auto with owner go.

## Open owner questions

No ENDGAME open-decision row for plan 05. Local questions:

| Question | Default if you shrug |
|---|---|
| Backfill `previewed` act rows? | No. Skip them. |
| Purge or archive old decisions in this plan? | No. Keep every row. |

## Parallel chats

Phases that edit `brain-ebay-pulse` or `brain-safe-act` are `solo`. Do not run this plan beside 06 or any other plan editing those files. 06 depends on this plan being Done.

```text
OK:   nothing overlapping; run the phases in order
NOT:  this plan beside 06; two chats on brain-safe-act or brain-ebay-pulse
```

## How to execute

1. Wait until plan 04 Status starts with Done. Leave **Auto-chain** off until you promote.
2. Chat slug: `Do KK brain/decision-log phase N`. One phase per chat.
3. Phases 1-7 write docs, SQL, and code only.
4. Owner go for phase 8 (apply), 9 (deploy pulse and safe-act), 10 (evidence queries).
5. Close marks this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row Done.
