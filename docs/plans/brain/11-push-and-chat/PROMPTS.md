# KK Brain push and chat — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/push-and-chat phase N`.

Hard rules across all phases (1–14): never call eBay, Amazon, TikTok, or social APIs; never spend money; never send customer email/push; never commit or push to `main`; never print secrets (VAPID, service role, cron); never run `supabase db push`; never require `deno` (Node 24 / `node --check`; never use `node:*` under `supabase/functions/`). Chat is **heavy**; push digest is **light**.

Phases 1–9 never apply SQL, deploy, or send a push. Phases **10 and 11** are **GATED** with `**Auto-run-gated:** on` (owner standing go 2026-12-07 — internal DB/Edge + one admin-only smoke push; Smojo uses `brain-exec-sql.mjs` / deploy / invoke, and marks `Blocked (<reason>)` via `mark-phase.ps1` without `-Chain` if any check fails).

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/push-and-chat phase 1. SOLO.

Read: docs/plans/brain/11-push-and-chat/README.md and PHASES phase 1; docs/plans/brain/09-trust-and-seatbelts/README.md Status; docs/plans/brain/10-brain-page/README.md Status; supabase/functions/send-push-notification/index.ts; stripe-webhook send-push call; pages/admin/settings.html push send; supabase/config.toml; sw.js notificationclick; supabase/functions/_shared/brainPulseUtils.ts sendPulseEmail; brain-ebay-pulse/index.ts Mode union; Plan 09 brainGovernor / settings_update; supabase/migrations/20260315_pwa_push.sql. Count supabase/functions/*/index.ts. Do not print keys.

Do: If plan 09 or plan 10 Status does not start with Done, stop and leave this plan Not started. Otherwise append "## Phase 1 findings" locking: callers + auth gap, empty Bearer on settings.html, missing config.toml block, sw.js opens data.url, sendPulseEmail only on mode send, chat home = mode chat on brain-ebay-pulse (no new function — cap), and free migration prefix 20261223. Mark this README, docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md Active. Preserve `**Auto-chain:** on` and `**Auto-run-gated:** on`.

Exit when: findings lock the chat home and 20261223; indexes Active; phase 1 Done.
Do not: deploy; send a push; add a function folder; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 1 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 2 - Prefs + email_fallback migration (solo)

```text
Do KK brain/push-and-chat phase 2. SOLO.

Read: README Decisions / Locked; PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql; Plan 09 brain_settings shape.

Do: Write supabase/migrations/20261223_brain_push_prefs.sql (NOT APPLIED header). Create public.brain_push_prefs (id uuid pk, theme text not null unique, enabled boolean not null default true, updated_at timestamptz not null default now()). Seed ten themes enabled: stock_sync, multi_buy, listing_health, ads, soft_profit, revive, velocity, support, health, experiment. RLS: enable, REVOKE ALL from PUBLIC/anon/authenticated, GRANT SELECT to authenticated with admin policy COALESCE(public.is_admin(), false), service_role all — zero authenticated writes. ALTER TABLE public.brain_settings ADD COLUMN IF NOT EXISTS email_fallback boolean not null default true.

Exit when: file has ten seeds, act-log RLS shape, and email_fallback default true; phase 2 Done.
Do not: apply it; grant public access; edit edge code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 2 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 3 - Send-push auth, theme gate, prefs mode

```text
Do KK brain/push-and-chat phase 3. Parallel group A (own files: supabase/functions/send-push-notification/index.ts, supabase/config.toml send-push block only, pages/admin/settings.html Bearer fix only).

Read: README findings; PHASES phase 3; stripe-webhook push body; amazonAuthUtils requireAdminJson pattern from Plan 09.

Do: Refuse callers that are not a real service-role bearer (constant-time vs SUPABASE_SERVICE_ROLE_KEY — forged unsigned {"role":"service_role"} JWTs return 401), admin JWT, or x-cron-secret. Keep accepting Stripe's target admin / no-theme body after auth. If body.theme or body.themes is set, load brain_push_prefs and send only when at least one theme is enabled; prefs read failure -> prefs_unavailable; all disabled -> theme_disabled. When theme/themes is present OR caller is cron secret, force target:"admin". Add admin-only mode prefs ({ mode:"prefs", theme, enabled }) that upserts via service_role client (table has zero authenticated writes). Add [functions.send-push-notification] verify_jwt = false in config.toml; CORS allow-headers include x-cron-secret. Fix settings.html to pass the signed-in session access token (do not flip PRIVILEGED_ADMIN_ACTIONS_DISABLED). Comment the three accepted callers.

Exit when: unauthenticated and forged-service_role paths return 401 in code; config block exists; themed/cron force admin; prefs mode exists; settings Bearer fixed; phase 3 Done.
Do not: deploy; send a live push; require a theme for Stripe; touch SQL scripts owned by phase 4.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 3 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 4 - Prefs SQL self-test / check / rollback

```text
Do KK brain/push-and-chat phase 4. Parallel group A (own files: scripts/supabase/brain-push-selftest.sql, brain-push-check.sql, brain-push-rollback.sql only).

Read: supabase/migrations/20261223_brain_push_prefs.sql; PHASES phase 4; scripts/supabase/brain-settings-selftest.sql pattern.

Do: Write brain-push-selftest.sql (DO block: ten seeds, unique theme, anon denial, non-admin 0-row, email_fallback default true, end RAISE EXCEPTION 'brain_push_selftest_passed'), brain-push-check.sql (SELECT-only drift), brain-push-rollback.sql (DROP TABLE brain_push_prefs; commented last-resort DROP COLUMN email_fallback).

Exit when: all three files exist and selftest ends with the rollback exception; phase 4 Done.
Do not: run on live (phase 10 does); edit send-push source.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 4 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 5 - Extend governor + settings_update for email_fallback (solo)

```text
Do KK brain/push-and-chat phase 5. SOLO.

Read: README; PHASES phase 5; _shared/brainGovernorCore.ts; _shared/brainGovernor.ts; brain-safe-act settings_update; scripts/brain/brain-governor-selftest.mjs.

Do: Extend validateAndMergeSettingsPatch to accept optional boolean email_fallback without breaking shallow merges. Update brain-governor-selftest.mjs. Extend settings_update to persist email_fallback when present (decision log before write; honor is_test). Run node scripts/brain/brain-governor-selftest.mjs.

Exit when: Node selftest exits 0 and settings_update accepts email_fallback; phase 5 Done.
Do not: deploy; flip live email_fallback; edit brain-ebay-pulse; require deno.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 5 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 6 - Pulse digest push + mode chat + email gate (solo)

```text
Do KK brain/push-and-chat phase 6. SOLO.

Read: README; PHASES phase 6; brain-ebay-pulse/index.ts; brainLog.ts; brainGovernor.ts isHeavyAllowed; send-push auth contract from phase 3.

Do: In brain-ebay-pulse/index.ts: extend Mode with "chat" (keep existing modes including score/evaluate/heartbeat/revive). After auth and BEFORE runAllSensors: if mode === "chat", require admin JWT (refuse cron), isHeavyAllowed else return usage_heavy_paused, read allowlisted columns only (no order/customer/reviewer PII; optional score/experiment/revive views fail open), write tools = one proposed decision (actor chat, usage_class heavy, optional is_test) via brainLog.ts + one linked bell (severity warn, created_for_date set), reply from tool results in code, return (no ai-generate; no marketplace or brain-safe-act act imports). Store path: after successful non-dry_run upsert, writtenKeys = returned dedupe_keys, freshAction = rows where key in writtenKeys and severity === "action"; if any survive prefs, await one digest POST (target admin, themes, url /pages/admin/brain.html#today, tag brain-action-<created_for_date>) via x-cron-secret — never log the secret; on push failure log + push_error, never fail store. mode send: skip sendPulseEmail when email_fallback is false.

Exit when: chat returns before sensors; digest uses upsert-returned keys only; email gate exists; chat path shows zero marketplace imports and zero PII selects; phase 6 Done.
Do not: deploy; send live push/email; add a new function; edit brainPulseSensors.ts; run sensors on chat.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 6 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 7 - Prefs UI + Plan 10 mounts (solo)

```text
Do KK brain/push-and-chat phase 7. SOLO.

Read: README; PHASES phase 7; docs/plans/brain/10-brain-page/README.md (index.js-only shell); pages/admin/brain.html; js/admin/brain/index.js; js/admin/brain/usage.js; send-push mode prefs contract.

Do: Keep brain.html script tags as ONLY index.js + pwa.js. Add #chat tab button + panel on brain.html; register #chat in index.js (lazy-import chat.js). Add js/admin/brain/push-prefs.js (list/toggle themes via mode prefs; optional email_fallback via settings_update). Mount prefs inside Usage by editing usage.js to import/mount push-prefs.js without rewriting kill-switch UI. Stub chat.js if missing. Run node --check on touched JS.

Exit when: node --check passes, #chat is selectable, Usage shows prefs, and brain.html has no extra script tags; phase 7 Done.
Do not: send a push; fill chat replies here; edit adminNav.js; add per-module script tags.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 7 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 8 - Chat UI

```text
Do KK brain/push-and-chat phase 8. Parallel group B (own file: js/admin/brain/chat.js only).

Read: README; PHASES phase 8; mode chat request shape from phase 6.

Do: Export mount(panel) like other Plan 10 tabs. Short transcript, one input, POST { mode:"chat", message } as signed-in admin to brain-ebay-pulse, render reply. Plain words for usage_heavy_paused. No act or marketplace buttons. Run node --check.

Exit when: node --check passes; phase 8 Done.
Do not: edit brain.html or index.js; call the live function; touch EMAIL-DECISION.md.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 8 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 9 - Email decision note

```text
Do KK brain/push-and-chat phase 9. Parallel group B (own file: docs/plans/brain/11-push-and-chat/EMAIL-DECISION.md only).

Read: README open question; docs/plans/brain/02-ebay-pulse/EMAIL-PATH.md; PHASES phase 9.

Do: Write EMAIL-DECISION.md. Default: after phase 11 push smoke succeeds, email_fallback becomes false; sendPulseEmail stays in the repo; until smoke, flag stays true. No keys.

Exit when: file states that default; phase 9 Done.
Do not: flip the flag; delete the helper; edit chat.js.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 9 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 10 - Apply + deploy + 401 (GATED — Auto-run-gated: on)

```text
Do KK brain/push-and-chat phase 10. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/11-push-and-chat/PHASES.md phase 10; supabase/migrations/20261223_brain_push_prefs.sql; scripts/supabase/brain-push-selftest.sql.

Do:
1. Verify PHASES rows through 8–9 are Done (worker file work complete).
2. Apply migration:
   `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261223_brain_push_prefs.sql`
   (NEVER `supabase db push`.)
3. Self-test:
   `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-push-selftest.sql --expect-error brain_push_selftest_passed`
4. RLS audit:
   `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_push_prefs`
   Require `RLS_AUDIT_PASSED`.
5. Record pre-deploy versions (`supabase functions list --project-ref yxdzvzscufkvewecvagq`, `git rev-parse HEAD`) and active admin `push_subscriptions` count in EVIDENCE.md. NEVER `functions download` in repo root.
6. Deploy:
   `supabase functions deploy send-push-notification --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
   `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
   `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`
7. Confirm unauthenticated POST and forged unsigned `{"role":"service_role"}` Bearer to send-push both return 401. Confirm real service-role Stripe-shaped auth is still accepted without sending a live order push. Append to EVIDENCE.md.

Exit when: migration live, selftest passed, RLS_AUDIT_PASSED, deploys clean, both 401 probes + admin sub count recorded; phase 10 Done.
Do not: send a Brain push yet; flip email_fallback; print secrets; use db push.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 10 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 11 - Push smoke, chat smoke, email flag (GATED — Auto-run-gated: on)

```text
Do KK brain/push-and-chat phase 11. SOLO (Auto-run-gated: on — owner standing go 2026-12-07).

Read: docs/plans/brain/11-push-and-chat/PHASES.md phase 11; EVIDENCE.md.

Do (admin-only; zero customer pushes; zero buyer email):
1. If active admin push_subscriptions count is 0, stop and leave email_fallback true (record blocker in EVIDENCE.md).
2. Else send one authenticated admin smoke push for an enabled theme (unique smoke tag) and record sent in EVIDENCE.md.
3. Admin JWT mode chat read-only smoke; prove usage_heavy_paused refuses writes.
4. Set email_fallback false via settings_update ONLY if sent >= 1; if sent = 0 or push errored, leave email_fallback true.

Exit when: EVIDENCE.md has sent count (or no-sub blocker), chat smoke result, and final email_fallback; phase 11 Done.
Do not: push to customers; email a buyer; retire email on sent < 1; send more than one smoke push; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 11 -Status Done -Chain` from the repo root (or if any step fails, mark `-Status "Blocked (<reason>)"` without `-Chain` and stop). Then stop.
```

## Phase 12 - Parked plan 02 status (solo)

```text
Do KK brain/push-and-chat phase 12. SOLO.

Read: EVIDENCE.md; this README; docs/plans/brain/02-ebay-pulse/README.md; PHASES phase 12.

Do: Update plan 02 README status to match evidence. Success + email_fallback false: admin push is delivery, email fallback off, leave 02 Parked unless its own Done-when is already met. Smoke failed: leave Parked and say why. Do not change 02 code.

Exit when: 02 status sentence matches evidence; phase 12 Done.
Do not: mark 02 Done only to tidy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 12 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 13 - Push and chat runbook (solo)

```text
Do KK brain/push-and-chat phase 13. SOLO.

Read: README; EVIDENCE.md; EMAIL-DECISION.md; PHASES phase 13.

Do: Write RUNBOOK.md covering themes (incl. experiment), digest rule, disabling a theme, chat heavy pause, email_fallback meaning, how to re-enable email, and auth callers.

Exit when: runbook exists; phase 13 Done.
Do not: send a push; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 13 -Status Done -Chain` from the repo root (or mark `Blocked (<reason>)` without `-Chain` on hard failure) and report its output. Then stop.
```

## Phase 14 - Indexes + plan close (solo)

```text
Do KK brain/push-and-chat phase 14. SOLO.

Read: this plan README, PHASES, EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done and EVIDENCE.md has push+chat proof. Grep chat path for zero marketplace imports. Set Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` on this README; set Status `Done (YYYY-MM-DD)` on both plan indexes and the roadmap row.

Exit when: all four Status values say Done (date); Auto-chain off; phase 14 Done.
Do not: close without smoke evidence; start plan 12 code; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/11-push-and-chat -Phase 14 -Status Done -Chain` from the repo root (next.ps1 should report `[brain/push-and-chat] all phases Done.`) and summarize the completed plan for Justin. Then stop.
```
