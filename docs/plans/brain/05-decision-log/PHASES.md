# KK Brain decision log — phases

**One-and-done.** Auto-chain stays off until promote. Gated phases 8, 9, 10 are Auto with owner go. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. This plan's hot files are `solo`, so run it in order.

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings / check SQL |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI (none here; the Brain page is plan 10) |
| `X` | Docs |
| `solo` | Shared files, live gates, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Re-read plan 04 README, both brain migrations, brain-ebay-pulse store path, brain-safe-act inserts, and config.toml function entries. Append a Phase 1 findings note to this plan README. Mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active only if 04 Status starts with Done. Leave Auto-chain off | Findings note present; phase 1 Done only when 04 is Done and indexes are Active; if 04 is not Done, leave this row Not started | Change function code; apply SQL; call eBay or Amazon; flip Auto-chain on |
| 2 | Decisions migration file | Not started | 1 | D | Write one migration, prefix confirmed free, creating brain_decisions and brain_metric_snapshots, nullable decision_id on brain_notifications and brain_act_log, indexes, the security_invoker view v_brain_decisions_recent, and idempotent backfill SQL. RLS copied from 20261117_brain_act_log.sql | File exists; status check lists proposed / approved / acted / reverted / inconclusive; anon and public revoked; authenticated gets SELECT only | Apply it; edit edge functions |
| 3 | Decision helper | Not started | 2 | F | Add supabase/functions/_shared/brainLog.ts. Insert requires usage_class light or heavy, status in the check list, and returns the new id. Export the actor vocabulary from the README | File exists; deno check on the helper passes | Deploy; edit brain-ebay-pulse or brain-safe-act; print secrets |
| 4 | Wire safe-act | Not started | 3 | solo | In brain-safe-act, confirm inserts a decision (approved) before the qty call and updates it to acted, reverted, or inconclusive. Undo sets reverted. Preview inserts nothing. A failed insert refuses the act and does not call qty sync | deno check passes; refusal path covered in code | Deploy; call eBay; change qty rules from plan 04 |
| 5 | Wire pulse store | Not started | 4 | solo | In brain-ebay-pulse mode store, insert one light decision per new bell row and set decision_id. preview and dry_run insert none. A failed insert skips the bell upsert | deno check passes; store / preview / send behavior otherwise unchanged | Deploy; send email; call eBay |
| 6 | Check SQL file | Not started | 5 | P | Write scripts/supabase/brain-decisions-check.sql with SELECT-only counts: decisions by status, notifications missing decision_id, act rows missing decision_id except previewed | File exists and contains no INSERT, UPDATE, DELETE, or DDL | Run it against live (phase 10 does); apply the migration |
| 7 | Runbook | Not started | 6 | X | Write docs/ops/brain-decision-log.md: how an admin reads the view, backfill rules, fail-closed behavior, and that phases 8-10 are Auto | File exists and links from this plan README | Apply, deploy, or commit secrets |
| 8 | Apply migration (GATED) | Not started | 7 | solo | Auto applies the migration on owner go. Confirm RLS and that backfill linked existing rows | Table and view live; check SQL counts match the README backfill rules | Deploy functions; run a live act; send email |
| 9 | Deploy pulse and safe-act (GATED) | Not started | 8 | solo | Auto deploys brain-ebay-pulse and brain-safe-act with verify_jwt false (auth stays in code). No new function | Unauthenticated POST returns 401 for both; config.toml function count unchanged | Call eBay; send email; start plan 06 |
| 10 | Live evidence (GATED) | Not started | 9 | solo | Auto runs the check SQL and a pulse dry_run. Record counts in the plan README | Dry_run added zero decisions; backfill gaps are only previewed act rows; 401s from phase 9 still hold | mode store against live unless the owner asks; marketplace calls |
| 11 | Indexes + plan close (solo) | Not started | 10 | solo | Confirm rows 1-10 are Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the docs/plans/roadmap.md row | All four Status values are Done (date) | Mark Done with a gated phase still open; start another plan's code |

## Suggested three-chat sets

None. Phases share the pulse function, the safe-act function, or a gate. Run one at a time.

**Solo:** 1, 4, 5, 8, 9, 10, 11

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
