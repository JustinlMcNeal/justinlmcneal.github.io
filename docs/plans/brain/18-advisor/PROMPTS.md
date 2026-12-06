# KK Brain Advisor — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/advisor phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs, never apply migrations or deploy, never spend money, never commit or push to main, never print secrets. Phases 6, 7, and 8 are gated. Workers do not run them.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/advisor phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 18; USAGE.md; ORG.md; 01b-dispatch-bridge/SETUP.md; plan 05, 06, 07, and 09 README files for real table names; plans 07 and 10 status lines.

Do: If 07 or 10 is not Done, write the blocker and stop. If both are Done, mark this plan Active on its README and the brain index row. Write findings: exact table and column names for decisions, scores, experiments, and the manual usage number; that SETUP.md's routine is webhook-only; deployed function-cap evidence. Write the schedule decision. Default: weekly Smojo dispatch, no new function, no pg_cron, unless the owner already typed an override in this README.

Exit when: findings and the schedule decision are in the README; phase 1 Done.
Do not: add a function; edit pulse files; print a webhook or sender key.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Digest table migration file

```text
Do KK brain/advisor phase 2.

Read: README findings + PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql.

Do: Write one migration for public.brain_advisor_digests with id, week_start (unique), body, suggestions jsonb, usage_class default heavy, status draft or published, notification_id, created_at. RLS on, admin read via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only.

Exit when: the file matches that RLS pattern; phase 2 Done.
Do not: apply it; grant anon.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Advisor input gather

```text
Do KK brain/advisor phase 3.

Read: README findings + PHASES phase 3; the tables phase 1 named; FISCAL gates.

Do: Add supabase/functions/_shared/brainAdvisorInputs.ts. Export a loader that reads recent decisions, score moves, experiment outcomes, the usage number, and trailing Orders-page profit versus $100, $150, and $200. No network and no model call. If a confirmed table is missing, return a packet field that says so.

Exit when: deno check passes; phase 3 Done.
Do not: insert a digest; call Grok or OpenAI.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Weekly task text

```text
Do KK brain/advisor phase 4.

Read: README + PHASES phase 4; brainAdvisorInputs.ts; USAGE.md heavy row for Advisor.

Do: Write docs/ops/brain-advisor.md. The task tells Smojo to load that packet, stay suggestions-only (process, tools, gate raises, usage and cost, what worked and what failed), skip when usage is over about 70% or unreadable, and skip a quiet week with no digest. Include the exact send.ps1 -Task string. No secrets.

Exit when: the file contains the task string and the skip rule; phase 4 Done.
Do not: dispatch Smojo; add a cron.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Advisor reader script

```text
Do KK brain/advisor phase 5.

Read: README + PHASES phase 5; an existing admin page's supabase client pattern.

Do: Add js/admin/brainAdvisor.js. It reads published brain_advisor_digests and brain_notifications where theme is advisor. Mount only if #brain-advisor or [data-brain-panel=advisor] is already in the page. Do not edit brain.html.

Exit when: node --check passes; brain.html is unchanged; phase 5 Done.
Do not: edit adminNav.js or pulse files.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Apply digest table (GATED)

```text
Do KK brain/advisor phase 6. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 6; the phase 2 migration.

Do: Apply brain_advisor_digests. Confirm RLS is on and week_start is unique.

Exit when: the table exists and anon has no grant; phase 6 Done.
Do not: publish a digest; deploy a function; print secrets.
```

## Phase 7 - Publish one digest (GATED)

```text
Do KK brain/advisor phase 7. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 7; docs/ops/brain-advisor.md.

Do: If weekly usage is over about 70%, skip and write the reason in the README. Otherwise have Smojo write one heavy suggestions digest from the packet, then insert one published brain_advisor_digests row (usage_class heavy) and one brain_notifications row with theme advisor. No push and no email.

Exit when: both rows exist, or the README records the usage skip; phase 7 Done.
Do not: change a gate, a price, or a listing; call a marketplace.
```

## Phase 8 - Record the weekly trigger (GATED)

```text
Do KK brain/advisor phase 8. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README schedule decision + PHASES phase 8.

Do: Record the weekly trigger. Default: the send.ps1 task from the runbook, no pg_cron, no new function. Add a cron only when phase 1 already contains the owner's written override, and only if the function count would not exceed the cap.

Exit when: the README states the trigger; the deployed function count is unchanged unless that override existed; phase 8 Done.
Do not: add a function on the default path.
```

## Phase 9 - Indexes + plan close (solo)

```text
Do KK brain/advisor phase 9. SOLO.

Read: README + PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-8 are Done. Set Status Done (date) on this README, the top plans index, the brain index, and the roadmap row.

Exit when: those four say Done; phase 9 Done.
Do not: start another plan's code.
Then stop.
```
