# KK Brain revive workflow — phases

**One-and-done.** Auto-chain stays off until promote. No gated phases (ENDGAME: none, code only). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. The one edit to `brain-ebay-pulse` is `solo`. Safe beside plan 09 until that edit.

| Parallel | Meaning |
|---|---|
| `P` | Prep / exclusion rules |
| `D` | Read-only SQL file |
| `F` | Edge function code and tests |
| `U` | Admin UI (none here; Revive board is plan 10) |
| `X` | Docs |
| `solo` | Shared pulse file, findings, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Re-check plan 07 is Done and brain_experiments source includes revive_step, skips, next_action, relaunch_week, and package. Re-grep migrations for a backorder column. Append findings. Mark indexes Active only if those columns exist. Leave Auto-chain off | Findings state the column check and that no backorder column exists; if columns are missing, leave this row Not started | Write a migration; deploy; edit sensorRevive |
| 2 | Lever order module | Not started | 1 | F | Add supabase/functions/_shared/brainRevive.ts with the eight levers in checklist order, importing windowFor from brainExperiment.ts rather than copying day counts | File exists; deno check passes; order matches REVIVE-CHECKLIST.md | Call eBay; duplicate the window numbers |
| 3 | Start triggers | Not started | 2 | solo | Add the start function: 30-day and 90-day silence, ebay_status active, do-not-list exactly false, status proposed, cap 5. CTR and soft-profit are not triggers | Unit-level function is in the module; a 90-day sale blocks start | Flip status to active; edit the sensor |
| 4 | Propose-end package | Not started | 3 | X | Add the package builder: summary, stock note, stop-restock note, site fire-sale note, human-end line. next_action propose_end only when no lever is open and at least one lever was tried or explicitly skipped | Builder returns a decision draft with lever propose_end; it has no end-listing call | Call ebay-manage-listing; auto-end |
| 5 | Exclusion guards | Not started | 4 | P | Skip the whole checklist when do-not-list is not exactly false, and when policy_flags.site_only_backorder is true. Log the skip. Do not treat a missing flag as backorder | Skips array gets ebay_do_not_list or site_only_backorder; other SKUs are unchanged | Invent a product column; skip every SKU |
| 6 | Wire evaluate source | Not started | 5 | solo | Call the revive helpers from mode evaluate in brain-ebay-pulse. New proposals and propose-end drafts go through brainLog.ts as light. Cap 5 starts. Do not deploy | deno check passes; no new function; config.toml unchanged | Deploy; schedule a cron; marketplace writes |
| 7 | Fixture tests | Not started | 6 | F | Add supabase/functions/_shared/brainRevive.test.ts. Cover do-not-list skip, 90-day sale blocks start, second lever refused while one is open, relaunch is one package, propose-end has no end call | deno test on that file passes | Hit the network; write to the database |
| 8 | Candidate query | Not started | 7 | D | Write scripts/supabase/brain-revive-candidates.sql as SELECT only: active, not do-not-list, no sale in 30 days and none in 90. Run it read-only and record the count in this README | README has the count; the file has no INSERT, UPDATE, or DELETE | Start experiments from the query; call eBay |
| 9 | Runbook | Not started | 8 | X | Write docs/ops/brain-revive-workflow.md. State that live behavior waits for a later brain-ebay-pulse deploy, which this plan does not do | File exists, linked from this README, and says never auto-end | Tell the owner the workflow is already live |
| 10 | Indexes + plan close (solo) | Not started | 9 | solo | Confirm rows 1-9 are Done and deno test still passes. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row | All four Status values are Done (date) | Deploy to make the close true; add a migration |

## Suggested three-chat sets

None while phase 6 is open. Before phase 6, do not pair two edits of `brainRevive.ts`.

**Solo:** 1, 3, 6, 10

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
