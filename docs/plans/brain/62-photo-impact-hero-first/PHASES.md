# KK Brain photo impact / hero-first — phases

**One-and-done.** Extends plan 51; no new Edge function. Auto-chain off until promote. Gated phases **5, 6**. Hard rule: real item photos only; never generate; never touch frozen coins, DO-NOT-LIST or backorder.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Done (2026-12-15) | 51, 44, 45, 61 Done | solo | Hard-stop unless plans 51, 44, 45 and 61 Status start with `Done`. Confirm README locks, indexes and roadmap row Status `Active`, Auto-chain on when owner promotes (this phase does the promote). Read-only: sample tonight’s eligible set under old rank vs proposed CTR/thin rank (impressions, views, CTR, live photo count, plan 61 photo cause if any) for ≥10 listable SKUs; note how many are thin (&lt;4 live photos) and how many have unused reals in pool. Record `Phase 1 findings` in README. | Findings in README; indexes Active; phase 1 Done | Apply SQL; deploy; image writes; change Core |
| 2 | Pure pick + edit + rest rules | Done (2026-12-15) | 1 | solo | Update `_shared/listingPhotoOptimizeCore.ts` (+ extend `scripts/brain/51-listing-photo-optimizer-selftest.mjs` or add `62-photo-impact-hero-first-selftest.mjs`): (a) `rankAndCap` / new rank helper using CTR, thin count, photo-cause flag, then score; (b) `chooseEdit` order reorder → crop → brighten → optional append when thin; (c) `championDecision` / rest helper: brighten-only keep/inconclusive → no 14d rest; (d) thin bar constant default 4; impression floor default 100. Selftest covers: reorder preferred over brighten; thin append when unused real exists; no append when already thick; brighten keep leaves challengable; reorder keep still rests; frozen/DNL still refused; lost fingerprint skip. | Selftest exit 0; phase 2 Done | Network; deploy; live writes; edit pulse/safe-act yet |
| 3 | Wire pick/write + optional view | Done (2026-12-15) | 2 | solo | Wire `listingPhotoOptimize.ts` pick to load traffic (and visibility photo-cause when cheap) into the new rank; wire write path so append uses real pool + provenance; settle path honors brighten rest exemption. If phase 1 findings need a durable queue, add `20270249_v_brain_photo_impact_queue.sql` (NOT APPLIED): security_invoker, revoke PUBLIC/anon, GRANT SELECT admin/service_role — else skip file and document “no migration” in README findings. `node --check` on touched TS; selftest exit 0. Update comment headers to cite plan 62. | Wire complete; selftest 0; phase 3 Done | Apply SQL; deploy; live image writes |
| 4 | Runbook + catalog notes | Done (2026-12-15) | 3 | B | Update `docs/ops/listing-photo-optimizer.md`: pick rank, edit order, thin append, brighten rest exemption, plan 62 link. Touch `crewAutomations.js` text only if the nightly blurb still says brighten-first. No UI. | Runbook matches locks; phase 4 Done | Deploy; push; live writes |
| 5 | Deploy + smoke (GATED) | Done (2026-12-15) | 3, 4 | solo | Owner go or Auto-run-gated on. Apply `20270249*` only if phase 3 created it (`brain-exec-sql`); anon has no SELECT. Deploy `brain-safe-act` and `brain-ebay-pulse` (`--no-verify-jwt`, `--use-api` on 502); unauth `image_auto` 401; function count unchanged. Dry `image_auto` pick (or pulse `listing_photo_optimize` dry): top picks show CTR/thin ordering vs score-only. One `is_test` write on an eligible non-coin, non-DNL SKU preferring reorder or append if available, else crop; read back; restore eBay + site. Record `EVIDENCE.md`. | Deployed; smoke restored; evidence written; phase 5 Done | Touch coins/DNL/backorder; generate images; print secrets; leave a live unrestored test |
| 6 | Scoped push + close (GATED) | Done (2026-12-15) | 5 | solo | Owner go or Auto-run-gated on. Push from a temp worktree off `origin/main`, no force: Core, Optimize, selftest(s), runbook, optional migration, pulse/safe-act only if this plan changed them, `crewAutomations.js` if touched, plan 62 docs, three indexes + roadmap. After push, confirm origin/main equals deployed for those backend files. Set Status `Done (YYYY-MM-DD)` and Auto-chain off on README and the three indexes (+ roadmap). | Only named files pushed; four Status values Done; phase 6 Done | Force push; copy whole local shared trees over main; start another plan’s code |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| (none until after phase 3 — shared modules) | | |

**Solo:** 1, 2, 3, 5, 6. Phase 4 may run alone as `B` after 3.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD)` · `Parked`
