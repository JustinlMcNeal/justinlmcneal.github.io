# KK Brain listing diagnosis and listing agent — phases

**Interview locked 2026-12-16. Status Active (Justin promoted 2026-12-20; plans 67 and 64 Done). Auto-run-gated off.** One phase per job. Auto-chain on. Gated phases **23–28**. No new Edge function. Marketplace writes only through existing plan 49 / 51 / 54 / 58 / 61 paths. Never auto-end. Never touch do-not-list. SQL through `brain-exec-sql`. No `supabase db push`. KK Listings never writes a listing.

Locked: diagnosis then agent then existing clocks; KK Listings is the plan 66 agent; Smojo reads until that bot exists; agent may change a lever only with a data reason; diagnosis ranks, agent may reorder, caps stop the night; missing diagnosis holds listing optimizer writes; 70% or away skips agent review and keeps the diagnosis lever; eBay plus matching site price/photo; site-only out; one open experiment; unlabeled sale is not a loss; family freeze wins for that lever; Performance plus what-needs-me plus Activity.

| Parallel | Meaning |
|---|---|
| `P` | Docs and cause contract |
| `A` | Pure rules and selftests |
| `U` | Brain UI, different files |
| `D` | Runbook |
| `solo` | Shared pulse, safe-act, schema apply, gates, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Done (2026-12-20) | Family-learning plan Done; owner promote | solo | Hard-stop unless plan 64 is Done and Justin promoted this plan. Confirm README locks and indexes. Read-only: count active eBay listings and groups; name live title, photo, price, visibility, multi-buy, and pack clocks; name current optimizer pickers; name Performance, Activity, and what-needs-me readers; confirm live adult-coin freeze; confirm next free migration prefix and that plan 64 has not claimed it; name whether diagnosis can reuse existing score, traffic, floor, and label views. Record `Phase 1 findings` in README. Set Status Active only after promote. | Findings in README; indexes Active iff promoted; phase 1 Done | Apply SQL; deploy; write a listing; promote without go; start while plan 64 is open |
| 2 | Cause contract | Done (2026-12-20) | 1 | P | Write `CAUSES.md`: every cause in the README contract, the lever it may name, the holds, and the losing-sale rule. Include label-pending, family freeze, open experiment, and healthy. | File covers every README cause and the losing-sale rule; phase 2 Done | Write code; invent a lever outside the lock |
| 3 | Diagnosis schema | Done (2026-12-20) | 1 | P | Write a `NOT APPLIED` migration on the prefix phase 1 named: one diagnosis row per listing per Eastern day, cause, lever, rank, evidence, agent review, RLS admin SELECT / service ALL, anon revoked. Write check and rollback scripts. | Files exist; header `NOT APPLIED`; check has no writes; phase 3 Done | Apply SQL; add an Edge function |
| 4 | Pure diagnosis rules | Done (2026-12-20) | 2 | A | Add a pure shared module and Node selftest: cause pick, lever pick, losing labeled sale not healthy, unlabeled sale stays `label_pending`, under-floor names price raise, thin profit does not cut price, family freeze blocks that lever, open experiment holds, group is one listing, DNL and freeze refuse writes. No Deno, `node:`, or network imports. | Selftest exits 0 on those cases; phase 4 Done | Call eBay or a model; write SQL live |
| 5 | Rank and fail-closed rules | Done (2026-12-20) | 4 | A | Extend the selftest: catalog rank by expected profit; caps take the top of that rank; agent reorder is allowed only with a data reason; missing diagnosis holds listing writes; agent skip at 70% or away keeps the diagnosis lever and rank. | Selftest exits 0 on rank, cap, hold, and skip cases; phase 5 Done | Change live caps; deploy |
| 6 | Diagnosis writer | Done (2026-12-20) | 3, 5 | solo | Add pulse mode `listing_diagnose`. It reads existing listing, score, traffic, floor, label, experiment, and visibility facts, writes one diagnosis row per active eBay listing, and writes nothing to a marketplace. Dry run writes nothing. Variation group is one row. | Selftest or local dry path writes diagnosis rows only in the test harness; marketplace write count 0; phase 6 Done | Deploy; arm cron; write a listing |
| 7 | Review window code | Done (2026-12-20) | 6 | solo | Add pulse mode `listing_review`. Until KK Listings exists, the mode records a Smojo review. After the bot exists, the mode stores the agent confirm or lever change with the data reason. The mode never calls a listing write. Skip the agent when usage is at least 70% or away mode is on, and keep the diagnosis lever. | Selftest covers Smojo review, agent lever change with reason, refuse a change with no reason, and usage skip; phase 7 Done | Create a bot; write a listing; deploy |
| 8 | Title and description consumer | Done (2026-12-20) | 6, 7 | solo | `listing_text_optimize` writes or drafts only listings whose reviewed lever is title or description, in diagnosis rank, inside the existing content cap. Missing diagnosis holds the text run. Family freeze and one open experiment still hold. | Selftest: named title lever can be picked; photo-named listing is skipped; missing diagnosis holds; phase 8 Done | Deploy; live title write |
| 9 | Photo consumer | Done (2026-12-20) | 6, 7 | solo | `listing_photo_optimize` writes only listings whose reviewed lever is photos, in diagnosis rank, inside the existing photo cap. Matching site photo copy stays on the plan 51 path. Missing diagnosis holds the photo run. | Selftest: named photo lever can be picked; title-named listing is skipped; missing diagnosis holds; phase 9 Done | Deploy; live photo write |
| 10 | Price, ads, Best Offer, site price consumer | Done (2026-12-20) | 6, 7 | solo | `price_offer_optimize` writes only the reviewed money lever for that listing, in diagnosis rank, inside existing money caps. Site price runs only when the product is also on the site and the lever is site price. Unlabeled profit does not open a profit-cause money write. Under-floor raise and thin-profit hold stay plan 65. Missing diagnosis holds the money run. | Selftest covers named price, named ads, site-price only when on site, label-pending hold, and missing-diagnosis hold; phase 10 Done | Deploy; live price write |
| 11 | Category and specifics consumer | Done (2026-12-20) | 6, 7 | solo | Plan 61 category and specifics writes run only when the reviewed lever is category or item specifics. Missing diagnosis holds those writes. Rank and existing plan 61 caps stay. | Selftest: named category lever can proceed; other levers skip; missing diagnosis holds; phase 11 Done | Deploy; live category write |
| 12 | Multi-buy and pack handoff | Done (2026-12-20) | 6, 7 | solo | Multi-buy and pack writes run only when the reviewed lever is multi-buy or pack. Missing diagnosis holds those writes. Floor, pack profit check, and existing caps stay. Revive, seller offers, and qty sync stay on their own paths. | Selftest: named multi-buy or pack can proceed; other levers skip; missing diagnosis holds; qty sync unchanged; phase 12 Done | Deploy; create a pack live; change qty |
| 13 | Hold-all proof | Done (2026-12-20) | 8, 9, 10, 11, 12 | solo | One dry proof across the consumers: a failed diagnosis pass writes zero title, photo, price, ads, Best Offer, site price, category, specifics, multi-buy, and pack changes. Qty sync dry path still runs. | Dry proof records zero listing optimizer writes; phase 13 Done | Live write; disable qty sync |
| 14 | KK Listings standing orders | Done (2026-12-20) | 2, 7 | P | Write `LISTING-AGENT.md`: reports to Smojo; Justin talks only to Smojo; reads the diagnosis; may confirm or change a lever with a data reason; may reorder the ranked queue; never writes a listing; never ends a listing; escalates conflicts to Smojo and what-needs-me. | File has read / decide / never / escalate; phase 14 Done | Create the bot; write a listing |
| 15 | Smojo routing | Done (2026-12-20) | 14 | P | Update plan 38 `ROUTING.md`: listing diagnosis and lever review go to KK Listings after the bot exists, and to Smojo before that. Justin still talks only to Smojo. Exceptions land on what-needs-me plus a Smojo ping. | Routing row and reply path exist; phase 15 Done | Give Justin a direct KK Listings chat |
| 16 | Performance diagnosis | Done (2026-12-20) | 6 | U | On the Performance tab, each active eBay listing shows today’s cause, lever, rank, and review state. Empty and missing-diagnosis states are visible. `node --check` on touched JS. | Performance row shows cause and lever; phase 16 Done | Add a new Tools tab |
| 17 | What-needs-me exceptions | Done (2026-12-20) | 7 | U | What-needs-me shows diagnosis failure, agent lever change, losing sale with no legal lever, and unlabeled loss wait that needs a person. Routine healthy rows stay off that list. | Exception kinds appear; healthy rows do not; phase 17 Done | Auto-approve an exception |
| 18 | Activity cause copy | Done (2026-12-20) | 8, 10 | U | Activity records the named cause and the write or hold. Plan 63 buckets stay. No new Approve for an auto write. | Copy selftest covers a diagnosis write row and a hold row; phase 18 Done | Rewrite plan 63 choice rules |
| 19 | Dry diagnosis audit | Done (2026-12-20) | 13, 16 | solo | Read-only audit of every active eBay listing: cause, lever, rank, label-pending, freeze, and whether a losing labeled sale is named. Write `DIAGNOSIS-AUDIT.md` and start `EVIDENCE.md`. | Audit lists every active eBay listing; phase 19 Done | Marketplace writes; invent missing labels |
| 20 | Runbook | Done (2026-12-20) | 14, 15, 19 | D | Write `docs/ops/listing-diagnosis-agent.md` and this plan’s `RUNBOOK.md`: clocks, causes, rank, caps, fail-closed hold, usage skip, Smojo path, KK Listings path, rollback. | Both files exist and name rollback; phase 20 Done | Push; deploy |
| 21 | Cron SQL | Done (2026-12-20) | 20 | solo | Write `NOT APPLIED` cron SQL for `listing_diagnose` at 3:15 AM ET and `listing_review` at 3:40 AM ET, with the same Eastern hour-guard pattern the current optimizer crons use. | SQL exists and stays unapplied; phase 21 Done | Apply cron; deploy |
| 22 | Pre-deploy check | Done (2026-12-20) | 18, 21 | solo | Run the plan 66 selftest and the related plan 49, 51, 54, 61, and 65 selftests. Confirm every new SQL file is still `NOT APPLIED`. Record the commands in `EVIDENCE.md`. | Selftests exit 0; SQL unapplied; phase 22 Done | Deploy; apply SQL |
| 23 | Apply + deploy (GATED) | Done (2026-12-20) | 22 | solo | Owner go. Backup. Apply the diagnosis migration and cron SQL with `brain-exec-sql`. Deploy touched functions only. Unauth write 401. Function count unchanged. Dry diagnose writes no listing. Record versions in `EVIDENCE.md`. | Schema and cron live; 401 holds; dry diagnose writes 0 listings; phase 23 Done | `supabase db push`; live listing write; print secrets |
| 24 | Dry run proof (GATED) | Done (2026-12-20) | 23 | solo | Owner go. Dry `listing_diagnose`, dry review, and dry title, photo, and price runs. Every active eBay listing has a diagnosis or the proof fails. Named levers match the dry picks. Written listing count is 0. Record `EVIDENCE.md`. | Dry proof recorded; writes 0; phase 24 Done | Live listing write |
| 25 | Live night (GATED) | Done (2026-12-20) | 24 | solo | Owner go. One real night after the clocks run, or one forced real run if the chat’s go covers that run. Confirm writes used only the named lever, caps held, a labeled losing sale has a named cause, and a diagnosis failure would have held writes. Record `EVIDENCE.md`. | Live night recorded; phase 25 Done | Touch DNL or frozen coins; leave an unrestored test write if the go required `is_test` |
| 26 | Bot creation (GATED) | Done (2026-12-20) | 14, 25 | solo | Owner go. Create **KK Listings** only, or Justin creates it. Load `LISTING-AGENT.md`. Record the name and date. No tokens. Do not create Support or Marketing. | KK Listings exists with standing orders; phase 26 Done | Create without go; create another bot; print secrets |
| 27 | Bot trial (GATED) | Done (2026-12-20) | 26 | solo | Owner go. One diagnosis review through Smojo. The agent confirms or changes one lever with a data reason. No listing write from the agent. Record `EVIDENCE.md`. | Trial recorded; agent wrote 0 listings; phase 27 Done | Agent writes a listing; skip Smojo |
| 28 | Scoped push + close (GATED) | Done (2026-12-20) | 27 | solo | Owner go. Temp worktree off `origin/main`, no force. Push only files this plan changed, plan 66 docs, runbook, routing, three indexes, roadmap. Set Status `Done (YYYY-MM-DD)` and Auto-chain off on README and the three indexes. | Only named files pushed; four Status values Done; phase 28 Done | Force push; unrelated files; start plan 41 |

## Suggested three-chat sets

```text
After phase 1:
  Chat 1: phase 2
  Chat 2: phase 3
After phase 5:
  phases 8 and 9 stay solo because both edit pulse
After phase 13:
  Chat 1: phase 16
  Chat 2: phase 17
  Chat 3: phase 18
```

**Solo:** 1, 6, 7, 8, 9, 10, 11, 12, 13, 19, 21, 22, 23, 24, 25, 26, 27, 28.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`

## Notes

- Implementation waits for plan 64 Done. Writing this plan does not start phase 1.
- Until phase 26, Smojo is the reviewer. The optimizers still require a diagnosis row.
- Multi-buy and pack clocks are named in phase 1. This plan does not invent a new money clock unless phase 1 proves those writes have none.
