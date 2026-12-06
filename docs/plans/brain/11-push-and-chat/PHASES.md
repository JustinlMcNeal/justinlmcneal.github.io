# KK Brain push and chat — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 9 and 10 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | - | solo | Require plan 10 Done. Read send-push-notification, its callers (stripe-webhook, pages/admin/settings.html), config.toml, sw.js notificationclick, brainPulseUtils sendPulseEmail, and push_subscriptions columns. Count function folders versus any documented cap. Record chat home: new brain-chat only with cap room, otherwise mode chat on brain-ebay-pulse. Mark indexes Active | README Phase 1 findings name callers, auth gap, click path, and chat home; indexes Active; phase 1 Done | Promote if plan 10 is not Done; deploy; send a push; print keys |
| 2 | Push prefs migration | Not started | 1 | D | Add one migration: table brain_push_prefs (theme text unique, enabled boolean default true) seeded with the nine themes in the README, RLS copied from 20261117_brain_act_log.sql (admin SELECT only). Also add brain_settings.email_fallback boolean not null default true | File exists; nine seeds; RLS matches; phase 2 Done | Apply it; grant public access |
| 3 | Send-push auth and theme gate | Not started | 1 | solo | In send-push-notification only: accept service-role bearer, admin JWT, or x-cron-secret; refuse everyone else. Optional theme: if set, send only when that prefs row is enabled; if prefs cannot be read, skip the themed send. No theme keeps today's order/admin behavior after auth. Add [functions.send-push-notification] verify_jwt = false in config.toml in the same change | Code and config block exist; a comment lists the three accepted callers; phase 3 Done | Deploy; send a push; break the stripe-webhook call shape |
| 4 | Action-item push wiring | Not started | 3 | solo | In brain-ebay-pulse store path, after rows are stored, POST send-push-notification for severity action items only (target admin, theme from the item, url /pages/admin/brain.html). Skip when email work is unrelated. A push failure is logged and does not fail the store. Read email_fallback and skip sendPulseEmail when it is false (default in the seed stays true). Classify this push as light | Code written; type check passes; phase 4 Done | Send a live push; delete sendPulseEmail; edit sensors |
| 5 | Chat function | Not started | 1 | F | Build the chat home phase 1 named. Admin JWT only. Heavy: refuse with usage_heavy_paused when the governor says heavy is paused. Read-only tools over the tables phase 1 listed. Write tools: one proposed decision via brainLog.ts and one bell row. No import of brain-safe-act, ebay, amazon, or tiktok clients. If this is a new function, add config.toml verify_jwt = false and in-code auth | Code written; type check passes; forbidden imports are absent; phase 5 Done | Deploy; call a marketplace; add the function if phase 1 said the cap is unknown |
| 6 | Prefs UI and page mounts | Not started | 2, 3 | solo | Add js/admin/brain/push-prefs.js (list themes, save enabled through a small admin mode on send-push-notification, not a direct table update). Add script tags and mount points on brain.html for prefs and for chat. Do not implement chat.js here | node --check passes; brain.html references both modules; phase 6 Done | Send a push; edit chat behavior; edit adminNav.js |
| 7 | Chat UI | Not started | 5, 6 | U | Fill js/admin/brain/chat.js only. Post the admin message to the chat home and render the reply. Show usage_heavy_paused in plain words. No tool buttons that write to eBay | node --check passes; phase 7 Done | Edit brain.html; call the chat endpoint against live; do another phase |
| 8 | Email decision note | Not started | 1 | X | Write EMAIL-DECISION.md: default is retire after phase 10; sendPulseEmail stays in the repo; email_fallback true until the smoke. Quote no keys | File exists and matches the README default; phase 8 Done | Turn the flag off; delete the email helper |
| 9 | Apply and deploy | Not started | 2, 3, 4, 5, 6, 7 | solo | Auto, owner go: re-check the function cap before deploying a new function; apply the prefs migration; deploy the functions this plan changed. Confirm unauthenticated send-push returns 401 and stripe's call shape is still accepted by the auth check (no live order) | Migration applied; functions deployed; 401 recorded; phase 9 Done | Send a Brain push; turn email off yet |
| 10 | Push smoke and email flag | Not started | 9 | solo | Auto, owner go: send one admin push for one enabled action theme to Justin's device and record sent count in EVIDENCE.md. On success set email_fallback false via settings_update. If the push fails, leave email_fallback true | Evidence has the sent count; the flag matches the result; phase 10 Done | Push to customers; email a buyer; send more than one smoke |
| 11 | Parked plan 02 status | Not started | 10 | X | Update docs/plans/brain/02-ebay-pulse/README.md status so it matches evidence. If the smoke succeeded and email_fallback is false, say delivery moved to admin push and email is fallback-off. Leave it Parked unless 02's own Done-when is already true. If the smoke failed, say Parked and why | 02 README matches EVIDENCE.md; phase 11 Done | Mark 02 Done only because this plan wishes it; edit 02 code |
| 12 | Push and chat runbook | Not started | 8, 10, 11 | X | Write RUNBOOK.md: which themes push, how to disable one, how chat refusal works, and what happened to email | Runbook exists; phase 12 Done | Send a push; deploy |
| 13 | Indexes + plan close | Not started | 12 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row | All four statuses are Done (date); phase 13 Done | Close if the smoke evidence is missing; start plan 12 code |

## Suggested three-chat sets

After phase 1, phase 2 (D) and phase 8 (X) are different letters, so the dispatcher runs the lower number first. Do not force them into one wave.

**Solo:** 1, 3, 4, 6, 9, 10, 13

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
