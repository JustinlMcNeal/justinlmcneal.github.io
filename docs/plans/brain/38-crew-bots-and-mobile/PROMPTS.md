# KK Brain crew bots and mobile — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/crew-bots-and-mobile phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/38-crew-bots-and-mobile-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/crew-bots-and-mobile phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 38); docs/plans/brain/01-foundation/ORG.md; docs/plans/brain/01b-dispatch-bridge/SMOJO-STANDING.md; scripts/kk-crew-dispatch/README.md; sw.js (notificationclick); supabase/functions/send-push-notification/index.ts (actions); pages/admin/brain.html; supabase/functions/brain-safe-act/index.ts.

Do: If plan 10, 11, or 18 is not Done, stop and leave this plan Not started. Otherwise mark this plan and the three indexes plus the roadmap row Active. Under Phase 1 findings, list where work runs (pulse, safe-act, dispatch scripts, Smojo standing rules). Name the chat UI file if it exists. Say whether brainGovernor.ts and brain_decisions exist. Record the function count and that this plan adds no function and no bot.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: create a bot; deploy; call a marketplace; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Template decision

```text
Do KK brain/crew-bots-and-mobile phase 2.

Read: ORG.md section "Premade vs scratch"; README decisions; PHASES phase 2.

Do: Write TEMPLATE-DECISION.md with one row for Pulse/Analytics, Listings, Merch/Pricing, Inventory/Parcel, Marketing, Support, and Advisor. The repo has no Grok template catalog, so each row says "not in repo" and decision scratch-with-locks, no new bot. Do not invent a product template name. If Justin already named a template in the README, copy that name and nothing else.

Exit when: seven rows exist and none invents a template; phase 2 is Done.
Do not: call grok.com; create a bot; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Routing table

```text
Do KK brain/crew-bots-and-mobile phase 3.

Read: ORG.md; ARCHITECTURE.md; README decisions; PHASES phase 3.

Do: Write ROUTING.md. One department per request. Qty lower -> Inventory + brain-safe-act. Title -> Listings + plan 14. Parcel -> Inventory + plan 13 theme restock. Price and ads -> Merch + plan 16. Buyer reply -> Support + plan 12 (draft until the owner adds the messaging scope). Cash question -> plan 37. Weekly digest -> Advisor Smojo dispatch task, no cron. Away toggle -> brain_settings.away_mode. Say channel packs are not extra departments.

Exit when: the file covers all seven departments and those examples; phase 3 is Done.
Do not: add a function; split eBay and Amazon into two departments; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Standing orders

```text
Do KK brain/crew-bots-and-mobile phase 4.

Read: ROUTING.md; TEMPLATE-DECISION.md; docs/plans/brain/01-foundation/DO-NOT-LIST.md; docs/plans/brain/01-foundation/CHANNELS.md; PHASES phase 4.

Do: Write STANDING-ORDERS.md. For each department: may read, may propose, may act, never. Never includes end-listing, do-not-list, backorder SKUs on marketplaces, spend, gate raises, and auto-send of buyer mail. Support may draft. Marketing may propose insert copy; Justin prints. Advisor suggests only.

Exit when: all seven sections exist; phase 4 is Done.
Do not: grant an unconfirmed marketplace write; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Scoreboard view

```text
Do KK brain/crew-bots-and-mobile phase 5.

Read: ROUTING.md lever names; PHASES phase 5; supabase/migrations/20261117_brain_act_log.sql.

Do: Add one migration creating security invoker view v_brain_dept_scoreboard. Group brain_decisions by the lever-to-department map. Counts: proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired. Exclude is_test rows. Revoke anon and public. Grant authenticated SELECT only. Do not invent bot actor names.

Exit when: the file matches that; phase 5 is Done.
Do not: apply it; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Away-mode columns

```text
Do KK brain/crew-bots-and-mobile phase 6.

Read: README Phase 1 findings; PHASES phase 6.

Do: If brain_settings is missing, mark Blocked on plan 09 and do not create the table. Otherwise add a migration: away_mode boolean not null default false on brain_settings. No authenticated UPDATE grant.

Exit when: the file matches that, or the README records Blocked; phase 6 is Done only when the file exists.
Do not: apply it; default the flag on; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Scoreboard and needs-me UI

```text
Do KK brain/crew-bots-and-mobile phase 7.

Read: PHASES phase 7; ROUTING.md; an existing js/admin/brain file for the client pattern.

Do: Add js/admin/brain/crewMobile.js only. Show department counts from the view, and a "what needs me" list of open action-severity bell rows with a thumb-sized open control. One column. Empty state if the view is missing. Do not call brain-safe-act.

Exit when: node syntax check passes; phase 7 is Done.
Do not: edit brain.html; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Push action URLs

```text
Do KK brain/crew-bots-and-mobile phase 8.

Read: sw.js notificationclick; send-push-notification actions default; PHASES phase 8.

Do: Keep dismiss as close. For action approve or undo, open the admin brain URL and append query action and the notification id from the payload. Do not fetch an act endpoint from the service worker. Do not edit js/shared/pwa.js or the default Open and Dismiss actions.

Exit when: the handler appends the query and does not call an act URL; phase 8 is Done.
Do not: deploy; send a push; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Wire the Brain page

```text
Do KK brain/crew-bots-and-mobile phase 9. SOLO.

Read: pages/admin/brain.html; js/admin/brain/crewMobile.js; PHASES phase 9.

Do: Add the script and a Crew tab. "What needs me" is the first block on that tab. Note a 390px check in the README (no horizontal scroll). Do not push.

Exit when: the script tag is present and the note is in the README; phase 9 is Done.
Do not: push to main; edit adminNav.js; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Bell phone pass and quick replies

```text
Do KK brain/crew-bots-and-mobile phase 10. SOLO.

Read: js/shared/adminNav.js stock_sync confirm path; README findings for the chat file; PHASES phase 10.

Do: Make confirm, dismiss, and undo usable without hover. On fetch failure, store the notification id in localStorage key kk-brain-retry and retry on online by calling brain-safe-act again. Add three chips: afford, what needs me, away. Put them on the chat UI if findings named one; otherwise put them on the needs-me list. Leave stock_sync rules unchanged.

Exit when: node syntax check passes and the stock_sync confirm path is still present; phase 10 is Done.
Do not: perform a live confirm; edit brain-ebay-pulse; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Away enforcement

```text
Do KK brain/crew-bots-and-mobile phase 11. SOLO.

Read: brain-safe-act/index.ts; brainGovernor.ts; PHASES phase 11.

Do: If brainGovernor.ts is missing, mark Blocked on plan 09 and stop. Export away_mode from the governor (missing row fails closed). In brain-safe-act, when away_mode is true, refuse price and ads acts with a named reason. Allow ebay_qty_lower only when that flag is already on. The settings toggle writes a decision or does not update. Do not edit brain-ebay-pulse. List the refusal codes in the README. Heavy dispatch pause is the runbook's job for Smojo, not a new cron.

Exit when: `node scripts/brain/38-crew-bots-and-mobile-p11-selftest.mjs` exits 0; refusal codes are in the README; phase 11 is Done.
Do not: deploy; turn away_mode on in the database; call eBay; add a function; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 12 - Deploy and admin push (GATED: owner go)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/crew-bots-and-mobile phase 12. SOLO.
Auto runs this with Justin's go. This push to main publishes admin JS.

Read: phase 5 and 6 SQL; PHASES phase 12.

Do: Apply the SQL, deploy brain-safe-act, and push the admin JS and sw.js to main. Re-check the function count. No new function. No new Grok bot.

Exit when: SQL is live, the function is deployed, and the push is recorded; phase 12 is Done.
Do not: send a customer push; call eBay; print bots.json.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 13 - Phone evidence (GATED: owner go)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/crew-bots-and-mobile phase 13. SOLO.
Auto runs this with Justin's go.

Read: RUNBOOK is not required yet; read PHASES phase 13 and the phone notes in the README.

Do: On a phone-width session, open needs-me, open a bell row, show a push approve URL landing on the confirm screen without an act, turn away_mode on and show a money act refuses, then turn it off. Write EVIDENCE.md.

Exit when: evidence shows those four checks and away_mode is off; phase 13 is Done.
Do not: leave away mode on; lower an eBay qty; print secrets.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 14 - Runbook

```text
Do KK brain/crew-bots-and-mobile phase 14.

Read: STANDING-ORDERS.md; ROUTING.md; EVIDENCE.md; README.

Do: Write RUNBOOK.md. How Smojo routes, how to read the scoreboard, phone confirm, push actions, the kk-brain-retry key, and away mode (heavy dispatch stays paused while the flag is on). Link standing orders and evidence from the README.

Exit when: RUNBOOK.md exists and is linked; phase 14 is Done.
Do not: change live flags; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Indexes + plan close (solo)

```text
Do KK brain/crew-bots-and-mobile phase 15. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-14 are Done, including gated 12 and 13. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 15 is Done.
Do not: mark Done with phase 13 open; create a bot; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
