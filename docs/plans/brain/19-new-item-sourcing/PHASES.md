# KK Brain new-item sourcing — phases

**One phase per job.** Auto-chain off until promoted. `**Auto-run-gated:** on` — gated phases **9, 10, 11** are SQL apply, pulse redeploy + 401, and one fictional `is_test` trial preview/save/reject (zero outbound HTTP) under owner standing go 2026-12-07. Every phase marks via `mark-phase.ps1 -Chain` (close: Done without `-Chain`). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. Same letter, Depends met, different files. `solo` runs alone.

| Parallel | Meaning |
|---|---|
| `P` | Policy / findings |
| `D` | Database files |
| `F` | New modules, not a new function folder |
| `U` | Admin UI |
| `X` | Docs |
| `solo` | Promote, pulse modes, live apply, deploy, smoke, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Done (2026-12-09) | - | solo | Require plans **05, 09, 13, and 17** Status start with `Done`, and `_shared/brainLog.ts`, `brain_settings`, `brain-ebay-pulse/index.ts`, `pages/admin/brain.html`, and `parcelPlanMath.js` exist (else leave Not started). Mark indexes Active. Re-read do-not-list codes, the live `ebay_do_not_list` column, parcel fallbacks (300, 55, 1.25, FX 7.21, min 0.5 kg), `import-from-1688` (paste-in, not search), and the Baestao parser path. Confirm `canonicalLever("supplier")` is `supplier`, `windowFor("supplier")` is null, and `trial_sku` is not an alias. Confirm `loadEbayDoNotListProductIds` returns empty on error. Write the Baestao MCP evaluation: parked, do not enable. Confirm prefix `20270206` is free and `20270205` is plan 18's. On promote set Auto-chain on and leave Auto-run-gated on. | Findings and MCP evaluation are in the README; Active only when 05+09+13+17 are Done; phase 1 Done | Call Apify or suppliers; add a function; edit parcelPlanMath.js or brainExperimentCore.ts; promote if deps are missing |
| 2 | Research ban-risk policy | Done (2026-12-09) | 1 | P | Write `docs/ops/brain-research-ban-risk.md`. Official APIs and first-party data. No eBay-page scrape. No Apify actor approved. `import-from-1688` is out of scope. | File states the bans and the paste-in rule; phase 2 Done | Run a scraper; accept risk on the owner's behalf |
| 3 | Landed math module | Done (2026-12-09) | 1 | F | Pure module. Add `supabase/functions/_shared/brainTrialMath.ts`. Reimplement inbound as `chargedKg = (rawGrams * volumeFactor) / 1000` and `shipCny = fixedCny + perKgCny * max(chargedKg, 0.5)` with fallbacks 300, 55, 1.25, and FX 7.21. Compare to the about $2 bar and a bundle path. | `node scripts/brain/19-new-item-sourcing-p3-selftest.mjs` exits 0; those fallbacks are in the file; phase 3 Done | Import the browser parcelPlanMath.js; call a network |
| 4 | Trial table migration file | Done (2026-12-09) | 1 | D | Write `supabase/migrations/20270206_brain_trial_candidates.sql`: working_name, source, demand_note, landed jsonb, hard_no_flags, channel_fit, status, estimated_cost_usd, decision_id, is_test, created_at. RLS copied from `20261117_brain_act_log.sql`. | File matches that RLS pattern; not applied; phase 4 Done | Apply it; grant insert to the browser role; use prefix `20270205` |
| 5 | Hard-no and channel-fit module | Done (2026-12-09) | 1 | F | Pure module. Add `supabase/functions/_shared/brainTrialPolicy.ts`. Refuse branded or IP unless the paste says clearly allowed. Flag liquids and electronics and leave them proposed. eBay shortlist only when a direct products read has `ebay_do_not_list === false`. Name/code match, null, or lookup error is site-only. Cap shortlist at 4 SKUs and about $50. Do not call `loadEbayDoNotListProductIds`. | `node scripts/brain/19-new-item-sourcing-p5-selftest.mjs` exits 0; do-not-list and error/null cannot get channel ebay; phase 5 Done | Shortlist a flagged liquid; treat an empty helper result as clear |
| 6 | Trial modes on Pulse | Done (2026-12-09) | 3, 4, 5 | solo | Add admin modes `trial_preview`, `trial_save`, and `trial_reject` on `brain-ebay-pulse`, branched before `runAllSensors`. Keep existing modes. Preview returns math and flags and writes zero rows. Save inserts a candidate and a `proposed` decision, lever `supplier`, and refuses unless settings were read and `acts_enabled === true`. Reject sets status `rejected`, keeps the row, and does not delete the decision. No outbound HTTP. Stop if the file has other uncommitted edits. If `brainLog.ts` or `brain_settings` is missing, stop Blocked and do not create them. Source-scan self-test. | `node scripts/brain/19-new-item-sourcing-p6-selftest.mjs` exits 0; modes do no outbound HTTP; phase 6 Done | Deploy; call 1688, Apify, or eBay; hardcode 14 or 21; add a trial_sku alias |
| 7 | Find supplier alts button | Done (2026-12-09) | 6 | U | Add `js/admin/brainSourcing.js` and one section on `pages/admin/brain.html`. The form pastes name, source, CNY, weights, and fees. It calls the trial modes. No fetch to suppliers. | `node --check js/admin/brainSourcing.js` passes; the page contains the section; phase 7 Done | Call external APIs; edit adminNav.js |
| 8 | Parcel trial-slot helper | Done (2026-12-09) | 3, 5 | F | Pure module. Add `supabase/functions/_shared/brainTrialSlot.ts`. It returns up to 4 shortlisted rows totaling at most about $50 for the parcel proposal. It refuses an over-cap set. It does not place them into a paid order. | `node scripts/brain/19-new-item-sourcing-p8-selftest.mjs` exits 0; over-cap input is refused; phase 8 Done | Edit parcelPlanMath.js; order goods |
| 9 | Apply trial table (GATED) | Done (2026-12-09) | 4 | solo | Standing go: apply `20270206_brain_trial_candidates.sql`. Audit RLS. Record proof in EVIDENCE.md. | Table exists; output contains `RLS_AUDIT_PASSED`; anon has no grant; phase 9 Done | Save a candidate; deploy; invoke Pulse |
| 10 | Redeploy Pulse modes (GATED) | Done (2026-12-09) | 6, 9 | solo | Standing go: redeploy `brain-ebay-pulse` only. `--unauth-check` returns 401. Deployed function count does not rise. | 401 confirmed; count unchanged; phase 10 Done | Create brain-sourcing; call suppliers; run preview/send/store |
| 11 | Dry smoke one candidate (GATED) | Done (2026-12-09) | 7, 8, 10 | solo | Standing go: one fictional `is_test` quote. `trial_preview`, then `trial_save`, then `trial_reject`, via `--body`. Record ids. Status ends `rejected`. No payment and no outbound HTTP. | Candidate and decision ids are in EVIDENCE.md; status ends rejected; phase 11 Done | Pay; scrape; enable Baestao MCP; DELETE `brain_decisions`; run mode store |
| 12 | Sourcing runbook | Not started | 11 | X | Write `docs/ops/brain-trial-sourcing.md`: button, math, hard nos, do-not-list fail-closed rule, slot, lever `supplier`, MCP still off. Link it from the README. | File exists and the README links it; phase 12 Done | Change runtime code |
| 13 | Indexes + plan close (solo) | Not started | 12 | solo | Confirm phases 1–12 Done and EVIDENCE.md has the rejected candidate id. Set Status Done (date) and Auto-chain off on this README; Done on `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap. Leave Auto-run-gated on. Mark phase Done **without** `-Chain`. | All four statuses Done (date); phase 13 Done | Place a supplier order; mark Done if the reject was skipped |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| 2 ban-risk policy | 3 landed math | 4 trial migration |

**Solo:** 1, 6, 9, 10, 11, 13. Phase 5 can follow that set (same letter F as phase 3, different file, after Depends are met). Phase 8 can follow 3 and 5.
