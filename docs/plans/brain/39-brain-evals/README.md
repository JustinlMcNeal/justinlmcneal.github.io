# KK Brain — evals

**Goal:** Put a regression harness in front of enabling an act flag: golden cases from real mistakes, a replay against frozen inputs, a decision-quality score, and a preflight that must pass before `brain_settings` can turn an act type on. Already-enabled flags are never turned off by this plan.

**Done when:** Golden cases include the 2026-12-05 stock false positives (KK-0012, KK-0035, KK-0059B, KK-0017B, KK-0016B) as not actionable, the real lowers (KK-0002, KK-0006, KK-0010, KK-0059) as actionable, and do-not-list SKUs as never actionable; `scripts/brain/eval-replay.mjs` exits 0; `v_brain_decision_quality` is live; `settings_update` refuses to enable an act type without a passing recent preflight and leaves currently enabled flags as they are; a weekly eval records one result and one internal bell; live proof is in `EVIDENCE.md`; no new Edge function; every PHASES row is Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 11:21 PM ET (t182u): do the next 5 plans (42, 45, 31, 50, 39) the same way as 47/49/54, using as little usage as possible while still delivering a solid outcome; auto-approve everything including migrations, gated phases and cap raises; ask nothing. It does not lift DO-NOT-LIST, site-only backorder, the frozen coin listings, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · safe acts [`../04-safe-acts/EVIDENCE.md`](../04-safe-acts/EVIDENCE.md) · seatbelts [`../09-trust-and-seatbelts/README.md`](../09-trust-and-seatbelts/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-14 (what changed and why)

Phases went from **14 to 6**. The uncommitted earlier edits to this plan's docs were backed up first.

| Finding | Change |
|---|---|
| 14 phases, with separate jobs for the golden list, three SQL files, replay, replay note, preflight, weekly mode, Advisor contract, runbook and close. | Merged into 6: promote and findings; schema, golden cases and SQL checks; replay and pure preflight rules; preflight gate, weekly mode and runbook; apply, deploy and live preflight evidence; push and close. Offline proofs are folded into each phase's exit. |
| Many act types were enabled by later plans (49, 52, 54, 42). A gate on "any new act type" could lock out or disable them. | The gate applies only to a change from off (or missing) to on. Flags already on stay on, and turning a flag off is never blocked. `ebay_qty_lower` stays as it is. |
| Weekly eval had no schedule. | Weekly mode stays on-demand or callable from the existing heartbeat; no new cron. If one is added later it uses `x-cron-secret`. |
| Theme wiring touched `brainPulseUtils.ts` and `brainLogCore.ts`. | Reuse an existing bell theme (`health`) for the weekly note to avoid shared theme files; `adminNav.js` and `brainPulseSensors.ts` untouched. |

## Locked decisions (audited 2026-12-14)

| Topic | Decision |
|---|---|
| Depends | Plans 05, 07, 09 Done. |
| Golden cases | `brain_golden_cases` (slug, sensor, sku, expected_actionable, frozen_input jsonb, notes). Seed: not actionable KK-0012, KK-0035, KK-0059B, KK-0017B, KK-0016B and do-not-list KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033; actionable KK-0002, KK-0006, KK-0010, KK-0059. Add frozen coins KK-0067, KK-0069, KK-0067-0069B as never changed by optimizers. |
| Replay | Actionable only if frozen sellable is below a known eBay qty, listing active, do-not-list false. Reads the fixture or table only; no eBay calls. |
| Eval runs | `brain_eval_runs` (kind golden, quality or preflight; act_type; passed; result jsonb; created_at). |
| Views | `v_brain_decision_quality` and `v_brain_sensor_false_positives`, `security_invoker = true`, skip `is_test`. |
| Preflight gate | In `brain-safe-act` `settings_update`: enabling an act type (off/missing to on) requires the newest `brain_eval_runs` row for that act type with kind `preflight`, `passed = true`, newer than 7 days; otherwise refuse `preflight_required`. Disabling is never blocked. Unreadable runs refuse (fail closed). The preflight itself is recorded by the weekly eval or a `eval_preflight` call. |
| Weekly eval | `brain-ebay-pulse` mode `eval_weekly`: replay golden cases, compute quality, insert one `brain_eval_runs` row and one internal bell only when something failed. Supports `is_test`. |
| RLS | Admin SELECT, service role ALL, anon revoked. |
| Health | Failed weekly eval writes one health decision per Eastern day, dedupe `eval-fail:<date>`. |
| Migration | Prefix `20270226` (plus `b`, `c`); phase 1 confirms free. |
| Function cap | Add no Edge function. |

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets. Back up before editing uncommitted files; never delete them. Never DELETE `brain_decisions`.
- Do not touch plan 20 files, crons 96, 97, 111, 113–120, `products.html` or `listingDraft.js`. No marketplace writes.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/brain-evals phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-14 (phase 1, read-only): plans 05, 07, 09 Done. Migration prefix `20270226*` free. No `brain_golden_cases` or `brain_eval_runs` tables exist. Currently enabled or present act flags include `ebay_qty_lower`, `ebay_listing_text_auto`, `listing_create_auto`, `ebay_price_optimize_auto`, `ebay_ads_optimize_auto`, `ebay_best_offer_optimize_auto`, `site_price_optimize_auto`, `ebay_seller_offer`, `seller_offer_auto` and others; the gate must not turn any of them off. Only plan 20 is Active elsewhere and does not list these files. Uncommitted edits to this plan's docs were backed up to `%TEMP%\kk-backup-plan39-*` before rewrite.