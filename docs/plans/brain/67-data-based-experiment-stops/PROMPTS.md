# KK Brain data-based experiment stops — prompts

One block → one **fresh** implementation chat. Authoring: [../../../plan-authoring.md](../../../plan-authoring.md). Trimmed 2026-12-20 from 15 phases to 6; each block names the old phases it covers (trim map in PHASES.md). Original prompts are in backups/plan67-pretrim-20261220/.

Usage-lean: follow `.cursor/rules/token-efficiency.mdc`. Read `docs/plans/brain/01-foundation/DO-NOT-LIST.md`, this plan's README and PHASES, only this block, and the files it names or edits. Never guess names; show the check behind any done/passing claim.

Every chat: read `docs/plans/brain/67-data-based-experiment-stops/README.md` locks first. Do not reopen Locked decisions. One phase per job, then stop. Mark the phase Done in PHASES only when every Exit is true, via `mark-phase.ps1`; on hard failure mark Blocked without `-Chain` and stop.

---

## Phase 1 — Promote + findings + rules sheet (old 1, 2) (solo)

```text
Do KK brain/data-based-experiment-stops phase 1. SOLO chat. (old 1, 2)

=== Old phase 1 — Promote + findings (solo) ===

Read: README + PHASES (phase 1) + docs/plans/roadmap.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/brain/64-family-listing-learning/README.md (amendment section).

Do: Hard-stop unless Justin promoted this plan in this chat or earlier. Flip this README, the top index, the brain index, and the roadmap row to Active. Confirm plan 64 shows Paused everywhere.
Read-only findings (SELECT via node scripts/supabase/brain-exec-sql.mjs, file greps):
  a) Distinct metric_date in brain_ebay_listing_traffic for the last 30 days; list gaps. Fewer than 7 consecutive recent days → set phase 1 Blocked (traffic import), name the fix, stop.
  b) Active + proposed brain_experiments by lever: started_at, impressions / clicks (Σ impressions × click_through_rate) / views since start, and what v2 would do (hold, target met, past 30 days).
  c) Every reader of WINDOW_RANGES, windowFor, window_ends_at, closed_reason, sample_below_floor across supabase/functions, js/admin, scripts.
  d) Per eBay category: count of listings eligible as comparison members (not DNL, frozen, backorder, 0-stock).
  e) Confirm migration prefix 20270253 is free.
Record "Phase 1 findings" in README.

Exit when: findings in README and indexes Active, or phase marked Blocked with the cause.
Do not: apply SQL; deploy; edit code.

=== Old phase 2 — Rules sheet (P) ===

Read: README (locks + Phase 1 findings) + PHASES phase 2 + supabase/functions/_shared/brainExperimentCore.ts (LEVER_ALIASES, WINDOW_RANGES, judgeExperiment, keepReason).

Do: Write docs/plans/brain/67-data-based-experiment-stops/RULES.md: lever → funnel step for every canonical lever; stop metric and target per step; click formula; 7-day min and 30-day cap; start-gate projection (trailing-14-day pace → days to target > 30 refuses); baseline look-back up to 60 days; comparison-group selection and adjusted-lift formula; 30% keep bar; neutral table by lever cost class; money-step profit per impression; closed_reason vocabulary; v1 levers left alone; how each phase 1 reader treats the new reasons. Three worked examples: 10,000 impressions/week listing, 500/week listing, a price cut.

Exit when: RULES.md covers every canonical lever and every new reason, and the examples add up.
Do not: change a lock; edit code.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/67-data-based-experiment-stops -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Stop.
```

## Phase 2 — Schema + pure stop/judge rules + loader (old 3, 4, 5) (solo)

```text
Do KK brain/data-based-experiment-stops phase 2. SOLO chat. (old 3, 4, 5)

=== Old phase 3 — Schema (A) ===

Read: README + RULES.md + PHASES phase 3 + supabase/migrations/20261220_brain_experiments.sql + the current v_brain_experiments_active definition.

Do: Write NOT APPLIED supabase/migrations/20270253_brain_experiment_data_stops.sql adding rules_version (int default 1), funnel_step, stop_metric, sample_target, sample_progress, min_ends_at, cap_ends_at, comparison (jsonb), with CHECKs on step / metric vocabulary. Extend v_brain_experiments_active (security_invoker = true) with progress, percent to target, days in, days to cap. RLS unchanged. Add SQL selftest, read-only check, and rollback scripts beside the existing brain SQL scripts.

Exit when: files exist; migration header says NOT APPLIED; the check script has no writes.
Do not: apply SQL; edit Edge code; chain the next phase.

=== Old phase 4 — Pure stop + judge rules (A) ===

Read: README + RULES.md + PHASES phase 4 + brainExperimentCore.ts (for shared types only).

Do: Create supabase/functions/_shared/brainExperimentStopCore.ts (pure; no Deno, node:, or network imports) and scripts/brain/67-data-stops-selftest.mjs. Implement: lever → step; target; progress from daily traffic rows; min / target / cap hold; start-gate projection; baseline look-back; comparison-group pick from candidate rows; adjusted lift; 30% keep bar; neutral by lever cost class; money-step profit per impression; harm passthrough; v1 → v2 conversion of a running row.

Exit when: the selftest exits 0 and covers busy keep at day 7, quiet cap → not_enough_traffic, start-gate refuse, neutral title keep, neutral price revert, comparison cancelling a sitewide drop, no-group fallback, thin baseline, and running-row conversion past 30 days.
Do not: edit brainExperimentCore.ts; call the DB; chain the next phase.

=== Old phase 5 — Traffic + comparison loader (A) ===

Read: README + RULES.md + PHASES phase 5 + brainExperimentStopCore.ts + the 20270229 traffic migration.

Do: Create supabase/functions/_shared/brainExperimentStopLoad.ts: read daily brain_ebay_listing_traffic for the listing (before and after) and for comparison candidates; exclude listings with a write or open experiment in either period (brain_experiments, brain_act_log), do-not-list, frozen, backorder, 0-stock; return the shapes the stop core (old phase 4) consumes. Add a fixture selftest.

Exit when: the selftest exits 0; a written sibling is excluded; nothing writes.
Do not: edit pulse or safe-act; chain the next phase.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/67-data-based-experiment-stops -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Stop.
```

## Phase 3 — Review wiring + start paths + start gate (old 6, 7) (solo)

```text
Do KK brain/data-based-experiment-stops phase 3. SOLO chat. (old 6, 7)

=== Old phase 6 — Review wiring (solo) ===

Read: README + RULES.md + PHASES phase 6 + brainExperimentCore.ts + brainExperiment.ts + the brain-ebay-pulse evaluate mode + plan 45 README locks.

Do: Rows with rules_version = 2 use the stop core and loader: write sample_progress and comparison nightly; hold before min and target; close at target with keep (target_keep) / neutral_keep / neutral_revert / harm; close at cap as inconclusive not_enough_traffic; keep settlement grace for money levers; keep contamination and early harm. Version 1 rows run exactly as today. Morning note and health decision unchanged in behavior.

Exit when: plan 45 and plan 67 selftests exit 0; dry evaluate on fixtures yields each new closed_reason; a v1 fixture is unchanged.
Do not: deploy; change harm math; chain the next phase.

=== Old phase 7 — Start paths + start gate (solo) ===

Read: README + RULES.md + PHASES phase 7 + Phase 1 findings (list of start paths).

Do: Every path that opens an experiment (plan 49 text, 51/62 photo, 54 price/ads/offer, 61 category/specifics, brain-safe-act matching proposal, multi-buy, bundle) writes rules_version = 2, funnel_step, stop_metric, sample_target, min_ends_at = start + 7d, cap_ends_at = start + 30d, and window_ends_at = cap_ends_at. Before click, conversion, and money starts, apply the start gate; a refusal logs hold reason visibility_first and starts nothing.

Exit when: selftests show each path writes v2 fields; a quiet fixture is refused with visibility_first; a busy fixture starts.
Do not: deploy; raise caps; chain the next phase.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/67-data-based-experiment-stops -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Stop.
```

## Phase 4 — Photo tweaks retired + optimizer settle + Brain page + runbook (old 8, 9, 10, 11) (solo)

```text
Do KK brain/data-based-experiment-stops phase 4. SOLO chat. (old 8, 9, 10, 11)

=== Old phase 8 — Retire small photo tweaks (C) ===

Read: README (Small photo tweaks and Photo coverage locks) + PHASES phase 8 + supabase/functions/_shared/listingPhotoOptimizeCore.ts + docs/plans/brain/62-photo-impact-hero-first/README.md.

Do: Stop proposing brighten-only, secondary-photo reorder, and unused-real append. Main-image swap and crop stay. Keep the append write helper for the photo coverage plan to reuse. Update plan 51 / 62 selftests.

Exit when: photo selftests exit 0; no brighten-only, secondary-reorder, or append candidate is produced.
Do not: touch text or price cores; deploy; chain the next phase.

=== Old phase 9 — Optimizer settle compatibility (C) ===

Read: README + RULES.md (reason table) + PHASES phase 9 + listingTextOptimizeCore.ts + priceOfferOptimizeCore.ts.

Do: Settle steps read the new reasons: target_keep → champion; neutral_keep → stays live, not champion, not lost; neutral_revert → restored, not lost; not_enough_traffic → neither, next start obeys the start gate. Retry-against-winner still works.

Exit when: plan 49 and 54 selftests exit 0 with a case for each new reason.
Do not: touch the photo core; deploy; chain the next phase.

=== Old phase 10 — Brain page display (C) ===

Read: README + RULES.md + PHASES phase 10 + js/admin/brain/performanceExpand.js + the Activity copy module.

Do: Active rows show "23 of 40 clicks · day 9 (min 7, cap 30)". Closed rows show a plain-language line: metric before → after, data amount, comparison note, adjusted lift, verdict. visibility_first shows as a hold reason. Bump ?v= on touched scripts in pages/admin/brain.html.

Exit when: the copy selftest covers active, each close reason, and a hold; the page loads with no console errors.
Do not: change plan 63 Approve/Deny rules; chain the next phase.

=== Old phase 11 — Runbook (D) ===

Read: README + RULES.md + PHASES phase 11.

Do: Write docs/ops/experiment-data-stops.md (steps, targets, cap, start gate, comparison group, keep bar, neutral table, reading a result line, rollback). Add pointers from the plan 45 / 49 / 51 / 54 runbooks and docs/ops/brain-sku-score-guide.md. In docs/tempPlan.md, mark the listing-experiment items this plan covers as moved here.

Exit when: the runbook exists and pointers are added.
Do not: push; chain the next phase.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/67-data-based-experiment-stops -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Stop.
```

## Phase 5 — Apply + deploy + switch running experiments (old 12, 13) (GATED, solo)

```text
Do KK brain/data-based-experiment-stops phase 5. SOLO chat. GATED: wait for Justin's go in this chat (unless the plan README says Auto-run-gated: on). (old 12, 13)

=== Old phase 12 — Apply + deploy (GATED, solo) ===

Read: README + PHASES phase 12 + the phase 3 migration and scripts.

Do: Apply the migration with brain-exec-sql. Run the SQL selftest and RLS audit. Deploy only touched functions. Confirm unauth write returns 401 and the function count is unchanged. Run a dry evaluate and confirm it writes nothing. Record EVIDENCE.md.

Exit when: migration live; 401 holds; dry run writes nothing; evidence recorded.
Do not: supabase db push; add a cron; print secrets; chain the next phase.

=== Old phase 13 — Switch running experiments (GATED, solo) ===

Read: README (Running experiments lock) + PHASES phase 13 + EVIDENCE.md.

Do: Dry run first: list each active row with its new step, target, progress, cap, and what the next review would do. Show it to Justin. After go, convert active rows to rules_version = 2 with cap_ends_at = started_at + 30d. Close nothing in this phase. Record counts in EVIDENCE.md.

Exit when: every eligible active row is v2; the dry list is recorded; nothing was closed by this phase.
Do not: close or revert rows directly; touch frozen or do-not-list listings; chain the next phase.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/67-data-based-experiment-stops -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Stop.
```

## Phase 6 — First live night check + scoped push + close (old 14, 15) (GATED, solo)

```text
Do KK brain/data-based-experiment-stops phase 6. SOLO chat. GATED: wait for Justin's go in this chat (unless the plan README says Auto-run-gated: on). (old 14, 15)

=== Old phase 14 — First live night check (solo) ===

Read: README + PHASES phase 14 + EVIDENCE.md (phase 5 / old 13 dry list).

Do: After the next 3:00 AM ET review, confirm progress is written on every v2 row, closes match the phase 5 (old 13) dry list, no unexpected revert happened, the morning note reads correctly, and a new optimizer start carries v2 fields or a visibility_first hold. Record EVIDENCE.md. Fix forward only inside this plan's files; anything larger blocks the close (old phase 15).

Exit when: evidence recorded with no unexplained close.
Do not: make manual listing writes; chain the next phase.

=== Old phase 15 — Scoped push + close (GATED, solo) ===

Read: README + PHASES (confirm phases 1–5 Done) + docs/plans/README.md + docs/plans/brain/README.md + roadmap.md + plan 64 README.

Do: Temp worktree off origin/main, no force. Push only this plan's files, the plan 64 / 66 amendment docs, the three indexes, and the roadmap. Set this README, both indexes, and the roadmap row to Done (YYYY-MM-DD). Flip plan 64 from Paused to Active in its README and all indexes.

Exit when: only named files pushed; this plan Done everywhere; plan 64 Active.
Do not: force push; start plan 64 work.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/67-data-based-experiment-stops -Phase 6 -Status Done
On hard failure mark Blocked without -Chain.
Then stop. (no -Chain — last phase)
```
