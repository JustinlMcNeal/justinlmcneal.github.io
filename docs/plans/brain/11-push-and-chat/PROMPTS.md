# KK Brain push and chat — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/push-and-chat phase N`.

Hard rules for every block: never call eBay, Amazon, or TikTok, never apply migrations or deploy, never spend money, never send a push or an email, never commit or push to main, never print secrets (VAPID, service role, cron). Phases 9 and 10 are gated: workers do not run them. Auto runs those with Justin's go.

---

## Phase 1 - Promote + findings

```text
Do KK brain/push-and-chat phase 1. SOLO.

Read: this plan README + PHASES phase 1; supabase/functions/send-push-notification/index.ts; the send-push call in stripe-webhook and pages/admin/settings.html; supabase/config.toml; sw.js notificationclick; supabase/functions/_shared/brainPulseUtils.ts sendPulseEmail; docs/plans/brain/02-ebay-pulse/README.md. Count supabase/functions/*/index.ts. Do not print keys.

Do: If plan 10 is not Done, stop. Otherwise mark this plan and the indexes Active. Write Phase 1 findings: who calls send-push, that the function body does not check the caller, whether config.toml has a block, whether sw.js opens data.url, and the chat home. Choose a new brain-chat function only if you can show the deployed count is under the cap. If the cap is unknown, the home is mode chat on brain-ebay-pulse.

Exit when: findings name the chat home; indexes are Active; phase 1 is Done.
Do not: deploy; send a push; edit pwa.js if the click path already navigates; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Push prefs migration

```text
Do KK brain/push-and-chat phase 2.

Read: README + PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql; the live-file shape of brain_settings from plan 09.

Do: One migration, next free prefix. Create public.brain_push_prefs (id uuid pk, theme text not null unique, enabled boolean not null default true). Seed stock_sync, multi_buy, listing_health, ads, soft_profit, revive, velocity, support, health, all enabled. RLS on, revoke anon/public, grant authenticated SELECT only, admin select via COALESCE(public.is_admin(), false), service role all. Add column email_fallback boolean not null default true on brain_settings if it is not already there.

Exit when: the file has nine seeds and the act-log RLS shape; phase 2 is Done.
Do not: apply it; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Send-push auth and theme gate

```text
Do KK brain/push-and-chat phase 3. SOLO.

Read: README findings + PHASES phase 3; send-push-notification/index.ts; the stripe-webhook request body (target admin, no theme).

Do: Refuse callers that are not the service-role bearer, an admin JWT, or x-cron-secret. Keep accepting the stripe body unchanged. If the JSON has a theme, load brain_push_prefs and send only when that row is enabled. If the prefs read fails, do not send that themed push. If theme is absent, keep the current fan-out after auth. Add [functions.send-push-notification] with verify_jwt = false in config.toml in this same change. Comment the three accepted callers.

Exit when: unauthenticated code path returns 401; config block exists; phase 3 is Done.
Do not: deploy; send a push; require a theme for the stripe call; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Action-item push wiring

```text
Do KK brain/push-and-chat phase 4. SOLO.

Read: README + PHASES phase 4; brain-ebay-pulse store path; brainPulseUtils sendPulseEmail.

Do: After a successful store, for each new item whose severity is action, POST send-push-notification with target admin, that item's theme, and url /pages/admin/brain.html. Use the cron secret header, not a logged key. If the push fails, log it and still return the store success. When brain_settings.email_fallback is false, skip sendPulseEmail. Leave the default true so email still sends until phase 10. Comment this push as light.

Exit when: type check passes; info items are not pushed; phase 4 is Done.
Do not: send a live push; delete sendPulseEmail; edit brainPulseSensors.ts; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Chat function

```text
Do KK brain/push-and-chat phase 5.

Read: README Phase 1 chat-home decision + PHASES phase 5; brainGovernor.ts; brainLog.ts.

Do: Implement the home phase 1 named (new function only if findings said the cap has room). Admin JWT only, no cron. Call the governor first. If heavy is not allowed, return usage_heavy_paused and stop. Read tools may select the brain tables phase 1 listed. Write tools may insert one proposed decision through brainLog.ts and one brain_notifications row. Build the reply in code from those tool results. Do not add a model and do not call ai-generate. Do not import brain-safe-act or any ebay, amazon, or tiktok client. New function: config.toml verify_jwt = false and auth in code.

Exit when: type check passes; a grep of the chat file shows no marketplace import; phase 5 is Done.
Do not: deploy; add a function the findings forbade; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Prefs UI and page mounts

```text
Do KK brain/push-and-chat phase 6. SOLO.

Read: README + PHASES phase 6; pages/admin/brain.html; send-push-notification/index.ts.

Do: Add an admin-only mode on send-push-notification that updates brain_push_prefs.enabled (service role write after the admin check). Add js/admin/brain/push-prefs.js to list themes and call that mode. Add mount points and script tags on brain.html for push-prefs.js and chat.js. Do not fill in chat.js beyond an empty file if it is missing.

Exit when: node --check js/admin/brain/push-prefs.js passes; brain.html references both files; phase 6 is Done.
Do not: send a push; edit adminNav.js; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Chat UI

```text
Do KK brain/push-and-chat phase 7.

Read: README + PHASES phase 7; the chat request shape from phase 5. Edit js/admin/brain/chat.js only.

Do: A short transcript, one input, post as the admin user, render the reply. If the error is usage_heavy_paused, say heavy chat is paused until the weekly number is under 70%. No button that calls an act or a marketplace.

Exit when: node --check passes; phase 7 is Done.
Do not: edit brain.html; call the live function; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Email decision note

```text
Do KK brain/push-and-chat phase 8.

Read: README open question + EMAIL-PATH.md + PHASES phase 8.

Do: Write EMAIL-DECISION.md in this folder. Default: after phase 10 succeeds, email_fallback becomes false and sendPulseEmail stays in the repo. Until that smoke, the flag stays true. No keys in the file.

Exit when: the file states that default; phase 8 is Done.
Do not: change the flag; delete the helper; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Apply and deploy

```text
Do KK brain/push-and-chat phase 9. SOLO.
Not dispatched to workers. Auto runs this with Justin's go: if phase 1 chose a new function, confirm the project is under the function cap first (a 402 on 2026-12-05 forced deletion of run-migration, run-migration-inventory, and db-check). Apply the prefs migration, deploy the changed functions, and record that an unauthenticated send-push call returns 401. Do not send a Brain push and do not turn email_fallback off.
```

## Phase 10 - Push smoke and email flag

```text
Do KK brain/push-and-chat phase 10. SOLO.
Not dispatched to workers. Auto runs this with Justin's go: send one admin push for one enabled action theme and record the sent count in EVIDENCE.md. If it succeeds, set email_fallback false through settings_update. If it fails, leave email_fallback true. Do not push to customers and do not email a buyer.
```

## Phase 11 - Parked plan 02 status

```text
Do KK brain/push-and-chat phase 11.

Read: EVIDENCE.md + this README + docs/plans/brain/02-ebay-pulse/README.md + PHASES phase 11.

Do: Update the plan 02 README status so it matches the smoke. Success plus email_fallback false: say admin push is the delivery path and email fallback is off, and leave 02 Parked unless its own Done-when is already met. Smoke failed: leave Parked and say why. Do not change 02's code.

Exit when: the 02 status sentence matches the evidence; phase 11 is Done.
Do not: mark 02 Done to be tidy; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Push and chat runbook

```text
Do KK brain/push-and-chat phase 12.

Read: README + EVIDENCE.md + EMAIL-DECISION.md + PHASES phase 12.

Do: Write RUNBOOK.md: which themes push, how to turn one off, when chat pauses, and what email_fallback means now.

Exit when: the runbook exists; phase 12 is Done.
Do not: send a push; deploy; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Indexes + plan close

```text
Do KK brain/push-and-chat phase 13. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done and the smoke evidence exists. Set Status Done (date) on this README, both plan indexes, and the roadmap row.

Exit when: those four statuses say Done (date); phase 13 is Done.
Do not: close without the smoke; start plan 12's code.
Stop.
```
