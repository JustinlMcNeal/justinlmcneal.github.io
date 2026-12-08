# KK Brain new-item sourcing — phases

**One phase per job.** Auto-chain stays off until this plan is promoted. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. Same letter, Depends met, different files. `solo` runs alone.

| Parallel | Meaning |
|---|---|
| `P` | Policy / findings |
| `D` | Database files |
| `F` | New modules, not a new function folder |
| `U` | Admin UI |
| `X` | Docs |
| `solo` | Pulse modes, live apply, deploy, smoke, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Mark this plan Active only if 13 and 17 are Done. Re-read do-not-list codes, parcelPlanMath fallbacks, import-from-1688 (paste-in, not search), and Baestao parser path. Write findings plus the Baestao MCP evaluation: parked, do not enable On promote set Auto-chain on and leave Auto-run-gated unchanged. | Findings and MCP evaluation are in the README; Active only when 13 and 17 are Done | Call Apify or suppliers; add a function; edit parcelPlanMath.js |
| 2 | Research ban-risk policy | Not started | 1 | P | Write docs/ops/brain-research-ban-risk.md. Official APIs and first-party data. No eBay-page scrape. No Apify actor approved. import-from-1688 is out of scope | File states the bans and the paste-in rule | Run a scraper; accept risk on the owner's behalf |
| 3 | Landed math module | Not started | 1 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainTrialMath.ts. Reimplement the parcel inbound formula with the documented fallbacks. Compare to the about $2 bar and a bundle path. Pure function | node scripts/brain/19-new-item-sourcing-p3-selftest.mjs exits 0; fallbacks 300, 55, and 1.25 are in the file | Import the browser parcelPlanMath.js; call a network |
| 4 | Trial table migration file | Not started | 1 | D | Write brain_trial_candidates: working_name, source, demand_note, landed jsonb, hard_no_flags, channel_fit, status, estimated_cost_usd, decision_id, created_at. RLS copied from 20261117_brain_act_log.sql | File matches that RLS pattern; not applied | Apply it; grant insert to the browser role |
| 5 | Hard-no and channel-fit module | Not started | 1 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainTrialPolicy.ts. Refuse branded or IP unless the paste says clearly allowed. Flag liquids and electronics. Force site-only when the name matches a do-not-list product. Cap shortlist at 4 SKUs and about $50 | node scripts/brain/19-new-item-sourcing-p5-selftest.mjs exits 0; do-not-list names cannot get channel ebay | Shortlist a flagged liquid automatically |
| 6 | Trial modes on Pulse | Not started | 3,4,5 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add admin modes trial_preview, trial_save, and trial_reject on brain-ebay-pulse. Save writes a candidate and a decision row, lever trial_sku. Reject does not delete the audit. Kill switch fails closed. Stop if the file has other uncommitted edits | node scripts/brain/19-new-item-sourcing-p6-selftest.mjs exits 0; modes do no outbound HTTP | Deploy; call 1688, Apify, or eBay |
| 7 | Find supplier alts button | Not started | 6 | U | Add js/admin/brainSourcing.js and one section on pages/admin/brain.html. The form pastes name, source, CNY, weights, and fees. It calls the trial modes. No fetch to suppliers | node --check passes; the page contains the section | Call external APIs; edit adminNav.js |
| 8 | Parcel trial-slot helper | Not started | 3,5 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainTrialSlot.ts. It returns up to 4 shortlisted rows totaling at most about $50 for the parcel proposal. It does not place them into a paid order | node scripts/brain/19-new-item-sourcing-p8-selftest.mjs exits 0; over-cap input is refused | Edit parcelPlanMath.js; order goods |
| 9 | Apply trial table (GATED) | Not started | 4,7 | solo | Auto, owner go: apply the migration. Confirm RLS | Table exists; anon has no grant | Save a candidate; deploy |
| 10 | Redeploy Pulse modes (GATED) | Not started | 6,9 | solo | Auto, owner go: redeploy brain-ebay-pulse only. Unauthenticated POST returns 401. Deployed function count does not rise | 401 confirmed; count unchanged | Create brain-sourcing; call suppliers |
| 11 | Dry smoke one candidate (GATED) | Not started | 8,10 | solo | Auto and Justin paste one fictional or real quote. Preview, save, then reject. Record ids. No payment | Candidate and decision rows exist; status ends rejected | Pay; scrape; enable Baestao MCP |
| 12 | Sourcing runbook | Not started | 11 | X | Write docs/ops/brain-trial-sourcing.md: button, math, hard nos, slot, MCP still off. Link it from the README | File exists and the README links it | Change runtime code |
| 13 | Indexes + plan close (solo) | Not started | 12 | solo | Confirm phases 1-12 Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses Done | Place a supplier order |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| 2 ban-risk policy | 3 landed math | 4 trial migration |

**Solo:** 1, 6, 9, 10, 11, 13. Phase 5 can follow that set (same letter F as phase 3, different file, after or with it if Depends are met).
