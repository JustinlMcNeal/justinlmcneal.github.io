# KK Brain Advisor — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/advisor phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may apply SQL, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/18-advisor-pN-selftest.mjs`. This plan does not deploy, does not invoke Pulse, and does not schedule cron.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/advisor phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 18; USAGE.md; ORG.md; FISCAL.md; PROFIT-SOT.md; 01b-dispatch-bridge/SETUP.md; plans 05, 06, 07, 09, and 10 README status lines; brainLogCore.ts THEME_LEVERS; brainExperimentCore.ts canonicalLever; supabase/config.toml function list.

Do: If plan 05, 06, 07, 09, or 10 Status does not start with Done, or `_shared/brainLog.ts` / brainLogCore.ts / brainPulseUtils.ts / brain_settings / brain_notifications / pages/admin/brain.html are missing, stop and leave Not started. Otherwise mark brain/18-advisor Active on the plan README, both indexes, and the roadmap; set **Auto-chain:** on and leave **Auto-run-gated:** on. Write "Phase 1 findings": exact table and column names for decisions, scores, experiments, and brain_settings.usage_week_pct; the settled profit filter (complete and estimated_no_ad_fee); that SETUP.md is webhook-only; deployed function-cap evidence; prefix 20270205 is unused; canonicalLever("advisor") is null so this plan opens no experiment. Schedule decision: weekly send.ps1 task, no new function, no pg_cron.

Exit when: findings and the schedule decision are in the README; phase 1 Done.
Do not: add a function; edit pulse, sensors, adminNav.js, or brain.html; print a webhook or sender key; promote if a dep is missing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Digest table migration file

```text
Do KK brain/advisor phase 2.

Read: README findings + PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql.

Do: Write supabase/migrations/20270205_brain_advisor_digests.sql for public.brain_advisor_digests with id, week_start (unique), body, suggestions jsonb, usage_class default heavy, status draft or published, notification_id, created_at. RLS on, admin read via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only. Header says NOT APPLIED.

Exit when: the file matches that RLS pattern and is not applied; phase 2 Done.
Do not: apply it; grant anon; use 20270206.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Advisor input gather

```text
Do KK brain/advisor phase 3.

Read: README findings + PHASES phase 3; the tables phase 1 named; FISCAL gates.

Do: Add supabase/functions/_shared/brainAdvisorInputs.ts. Export a loader that reads recent decisions, score moves, experiment outcomes, usage_week_pct, and trailing Orders-page profit versus $100, $150, and $200, using only phase 1 column names and the settled profit filter. No network and no model call. If a required table or brain_settings cannot be read, throw. Do not substitute an empty list and call it success.

Exit when: `node scripts/brain/18-advisor-p3-selftest.mjs` exits 0 and covers the throw-on-missing path; phase 3 Done.
Do not: insert a digest; call Grok or OpenAI; recreate brainLog.ts or brain_settings.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 4 - Weekly task text

```text
Do KK brain/advisor phase 4.

Read: README + PHASES phase 4; brainAdvisorInputs.ts; USAGE.md heavy row for Advisor; scripts/kk-crew-dispatch/send.ps1 (the -Task parameter only).

Do: Write docs/ops/brain-advisor.md. The task tells Smojo to load that packet, stay suggestions-only (process, tools, gate raises as sentences, usage and cost, what worked and what failed), skip when usage_week_pct is null or >= 70, and skip a quiet week with zero rows. Include the exact powershell -NoProfile -File scripts/kk-crew-dispatch/send.ps1 -Task "..." string. No secrets, no webhook URL.

Exit when: the file contains the task string and the skip rule; phase 4 Done.
Do not: run send.ps1; add a cron; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Theme wire + reader (solo)

```text
Do KK brain/advisor phase 5. SOLO.

Read: README + PHASES phase 5; brainPulseUtils.ts PulseItem theme union; brainLogCore.ts THEME_LEVERS; an existing admin page's supabase client pattern. Stop if another Active plan is editing brainPulseUtils.ts or brainLogCore.ts.

Do: Add advisor to PulseItem["theme"] in brainPulseUtils.ts. Set THEME_LEVERS.advisor = "advisor" in brainLogCore.ts (not in brainPulseUtils.ts). Add js/admin/brainAdvisor.js. It reads published brain_advisor_digests and brain_notifications where theme is advisor. Mount only if #brain-advisor or [data-brain-panel=advisor] is already in the page. Do not edit brain.html or adminNav.js. Do not add a BELL_THEME_PAGES key. Source-scan self-test must see both edits and must reject a hardcoded 14 or 21.

Exit when: `node scripts/brain/18-advisor-p5-selftest.mjs` exits 0; `node --check js/admin/brainAdvisor.js` passes; brain.html and adminNav.js are unchanged; phase 5 Done.
Do not: edit adminNav.js, brain.html, or pulse files; open a brain_experiments row.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Prove the theme edit by reading source. Do not import an edge file that uses Deno.
```

## Phase 6 - Apply digest table (GATED)

```text
Do KK brain/advisor phase 6. SOLO.
**Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI below.

Read: README + PHASES phase 6; supabase/migrations/20270205_brain_advisor_digests.sql.

Do:
1. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270205_brain_advisor_digests.sql` (never `supabase db push`).
2. `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_advisor_digests` and require the output to contain RLS_AUDIT_PASSED.
3. Record both results in EVIDENCE.md.
Do not: insert a digest; deploy a function; invoke Pulse; schedule cron; print secrets.

Exit when: the table exists, anon has no grant, and EVIDENCE.md has the audit line; phase 6 Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 6 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 7 - Publish one digest (GATED)

```text
Do KK brain/advisor phase 7. SOLO.
**Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI below. Standing go covers this insert only because it is an is_test admin bell, not a marketplace write, spend, customer email, customer push, or push to main.

Read: README + PHASES phase 7; docs/ops/brain-advisor.md; brainAdvisorInputs.ts. Require brainLog.ts and brain_settings. If either is missing, mark Blocked and do not create them.

Do:
1. `node scripts/supabase/brain-exec-sql.mjs --query "select usage_week_pct from public.brain_settings where id = 1"`.
2. If that value is null or >= 70, or the gather packet is a quiet week, write the reason in the README and insert zero rows.
3. Otherwise write scripts/supabase/brain-advisor-publish.sql that inserts one brain_decisions row (status proposed, lever advisor, usage_class heavy, is_test true), one published brain_advisor_digests row, and one brain_notifications row (theme advisor, decision_id set, dedupe_key prefixed test:, payload.is_test true). Then `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-advisor-publish.sql`.
4. Record ids or the skip in EVIDENCE.md and the README.
Do not: change a gate, a price, or a listing; send push or email; DELETE brain_decisions; deploy; invoke Pulse; schedule cron.

Exit when: both rows exist, or the README records the skip and no new rows were inserted; phase 7 Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 7 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 8 - Record the weekly trigger

```text
Do KK brain/advisor phase 8.

Read: README schedule decision + PHASES phase 8; docs/ops/brain-advisor.md.

Do: Record the weekly trigger in the README as the send.ps1 -Task string from the runbook. State that no pg_cron row was added and the deployed function count is unchanged.

Exit when: the README states that trigger; phase 8 Done.
Do not: run send.ps1; add a function; install cron.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Indexes + plan close (solo)

```text
Do KK brain/advisor phase 9. SOLO.

Read: README + PHASES + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-8 are Done and EVIDENCE.md has the RLS line plus either the digest and bell ids or the usage/quiet skip. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README; Done (date) on the top plans index, the brain index, and the roadmap row. Leave Auto-run-gated on.

Exit when: those four say Done (date); phase 9 Done.
Do not: mark Done if phase 7 has neither rows nor a recorded skip; start another plan's code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/18-advisor -Phase 9 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
