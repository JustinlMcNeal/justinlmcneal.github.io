# KK Brain crew bots and mobile — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/crew-bots-and-mobile phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block, after Justin's go in that chat. Standing go does not cover phases 12-13 (phase 12 pushes `main`; neither phase sends a customer push). This plan adds no theme. Do not edit `PulseItem` or `THEME_LEVERS`. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Phase 11 proves the away gate with `node scripts/brain/38-crew-bots-and-mobile-p11-selftest.mjs`. UI files use `node --check`. Do not add a self-test for a doc-only phase.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/crew-bots-and-mobile phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 38); docs/plans/brain/01-foundation/ORG.md; docs/plans/brain/01b-dispatch-bridge/SMOJO-STANDING.md; scripts/kk-crew-dispatch/README.md; sw.js (notificationclick); supabase/functions/send-push-notification/index.ts (actions); pages/admin/brain.html; supabase/functions/brain-safe-act/index.ts.

Do: If plan 10, 11, or 18 Status does not start with Done, or pages/admin/brain.html, scripts/kk-crew-dispatch/next.ps1, or brainGovernor.ts is missing, stop and leave this plan Not started. Do not create the governor. Otherwise mark this plan and the three indexes plus the roadmap row Active. Set Auto-chain on and leave Auto-run-gated off. Under Phase 1 findings, list where work runs (safe-act, dispatch scripts, Smojo standing rules). Name the chat UI file if it exists. Record the function count, that this plan adds no function and no bot, that no supabase/migrations/20270225* file exists (neighbors plan 37 20270224 and plan 39 20270226), and that this plan adds no PulseItem theme.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: create a bot; deploy; call a marketplace; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated:** off. Confirm prefix 20270225 is unused before writing SQL. Do not edit PulseItem or THEME_LEVERS.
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

Do: Add supabase/migrations/20270225_v_brain_dept_scoreboard.sql creating security invoker view v_brain_dept_scoreboard. Group brain_decisions by the lever-to-department map. Counts: proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired. Exclude is_test rows. Revoke anon and public. Grant authenticated SELECT only. Do not invent bot actor names.

Exit when: the file matches that; phase 5 is Done.
Do not: apply it; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Away-mode columns

```text
Do KK brain/crew-bots-and-mobile phase 6.

Read: README Phase 1 findings; PHASES phase 6.

Do: If brain_settings is missing, mark Blocked on plan 09 and do not create the table. Otherwise add supabase/migrations/20270225b_brain_settings_away_mode.sql: away_mode boolean not null default false on brain_settings. No authenticated UPDATE grant.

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
Do not: deploy; turn away_mode on in the database; call eBay; add a function; edit PulseItem or THEME_LEVERS; edit brain-ebay-pulse; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 12 - Deploy and admin push (GATED: owner go)

```text
Do KK brain/crew-bots-and-mobile phase 12. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover this phase (it pushes main). No customer push.

Read: PHASES phase 12; supabase/migrations/20270225_v_brain_dept_scoreboard.sql; supabase/migrations/20270225b_brain_settings_away_mode.sql; supabase/config.toml.

Do:
1. Confirm supabase/config.toml gained no new function block and no new folder under supabase/functions/.
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270225_v_brain_dept_scoreboard.sql
3. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270225b_brain_settings_away_mode.sql
4. node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_settings
   Require the output to contain RLS_AUDIT_PASSED.
5. node scripts/supabase/brain-exec-sql.mjs --query "select grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = 'v_brain_dept_scoreboard' order by 1"
   Require anon absent. Require authenticated SELECT.
6. supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
7. node scripts/supabase/invoke-brain-pulse.mjs --fn brain-safe-act --unauth-check
   Expect 401. Do not deploy brain-ebay-pulse. Never supabase functions download in the repo root. Never supabase db push.
8. After the same owner go, commit and push only pages/admin/brain.html, js/admin/brain/crewMobile.js, js/shared/adminNav.js, and sw.js. Do not bundle unrelated dirty files. Do not call send-push-notification.
Record the 401, the grant rows, and the push in the README.

Exit when: both SQL files are applied; brain-safe-act is deployed; the 401 is recorded; those four paths are on main; phase 12 is Done.
Do not: send a customer push; create a Grok bot; call eBay; print bots.json.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Phone evidence (GATED: owner go)

```text
Do KK brain/crew-bots-and-mobile phase 13. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover this pass. No customer push and no marketplace write.

Read: PHASES phase 13; the phone note in the README; plan 09 settings_update contract (decision before write, is_test).

Do: On a phone-width session (about 390px, Microsoft Edge):
1. Open the Crew tab. "What needs me" is the first block. Open one bell row. The control is usable without hover.
2. Open the admin brain URL a push Approve action would open (query action and notification id). It lands on confirm and does not call brain-safe-act by itself. Do not call send-push-notification.
3. Read away_mode. Set it true with settings_update `{ mode: "settings_update", away_mode: true, is_test: true }`. A price or ads preview must refuse, with zero marketplace calls. ebay_qty_lower is unchanged.
4. Restore the prior away_mode (false unless step 3 read true) with settings_update and is_test true in the same visit.
Write EVIDENCE.md with the four checks and the restored value. Do not DELETE brain_decisions.

Exit when: evidence shows those four checks and away_mode is back to its prior value; phase 13 is Done.
Do not: leave away mode on; lower an eBay qty; send a customer push; deploy; push to main; print secrets.
On hard failure: restore away_mode if you changed it, then `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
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

Do: Confirm phases 1-14 are Done, including gated 12 and 13, and away_mode is off. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off.

Exit when: those four statuses say Done (date); phase 15 is Done.
Do not: mark Done with phase 13 open; create a bot; start another plan's code; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/38-crew-bots-and-mobile -Phase 15 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
