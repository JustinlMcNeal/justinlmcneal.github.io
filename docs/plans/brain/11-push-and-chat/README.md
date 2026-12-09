# KK Brain — push and chat

**Goal:** Deliver action-level Brain items to Justin's admin devices through the existing Web Push stack (per-theme switch, fail-closed), add an admin-only in-app Brain chat that reads Brain tables and files proposals without marketplace writes, and retire Pulse email after one live admin push proves out.

**Done when:** `brain_push_prefs` is live (ten themes seeded enabled, admin SELECT, anon revoked); `send-push-notification` refuses unauthenticated callers and forged unsigned `service_role` JWTs (`401`) while still accepting Stripe's real service-role order push and admin JWT / cron-secret Brain pushes; a successful `mode:"store"` run emits **at most one** admin digest push covering newly written `severity = 'action'` items whose themes are enabled (info/warn never push; prefs unread → skip themed push; cron/themed calls force `target:"admin"`); `mode:"chat"` on `brain-ebay-pulse` is admin JWT only, pauses when `usage_week_pct` is null/`>= 70`, reads an allowlisted Brain column set, can insert one `proposed` decision + one `warn` bell row, and never imports act/marketplace clients; Brain UI mounts through Plan 10's `index.js` pattern (`#chat` + Usage prefs subsection — no extra `brain.html` script tags); `email_fallback` lands on `brain_settings` (default `true`), flips to `false` via `settings_update` **only when smoke `sent >= 1`**, and gates `mode:"send"` only; push+chat smoke sit in `EVIDENCE.md`; plan 02 README states the honest delivery status.

**Status:** Done (2026-12-08)

**Auto-chain:** off

**Auto-run-gated:** on

**Gated phases:** 10, 11

Gated phases are internal apply/deploy/401 and one **admin-only** smoke push + chat (zero marketplace writes, zero spend, zero customer email/push, zero push to `main`). Smojo runs them sequentially under owner standing go via local CLI.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · email path [`../02-ebay-pulse/EMAIL-PATH.md`](../02-ebay-pulse/EMAIL-PATH.md) · page [`../10-brain-page/README.md`](../10-brain-page/README.md) · seatbelts [`../09-trust-and-seatbelts/README.md`](../09-trust-and-seatbelts/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

`send-push-notification` already sends Web Push (`push_subscriptions`, VAPID) and is called by `stripe-webhook` (service-role bearer, `target:"admin"`, no theme) and by `pages/admin/settings.html` (currently `Authorization: Bearer ${""}` behind `PRIVILEGED_ADMIN_ACTIONS_DISABLED = true`). The function body does **not** check the caller, and `supabase/config.toml` has no `[functions.send-push-notification]` block. `sw.js` already opens `data.url` on `notificationclick`. Pulse email still goes through Resend in `brainPulseUtils.ts` (`mode:"send"` + `confirm:true`); plan 02 is Parked for email. The project sits at the ~100 Edge Function cap (HTTP `402` on 2026-12-05; ~101 local function folders), so chat must be a new `mode:` on `brain-ebay-pulse`.

## What the 2026-12-07 audit fixed

| Gap in the first draft | Fix in this version |
|---|---|
| Allowed a new `brain-chat` function "if room" while local folders already sit at ~101 and ENDGAME says **no plan adds a function**. | Locked chat home to `mode:"chat"` on `brain-ebay-pulse` (admin JWT only, no cron, no new `config.toml` function entry). |
| Wired push + `email_fallback` on the **store** path, but `sendPulseEmail` only runs on `mode:"send"`. | Push digest runs after successful **store** (newly written action rows only). `email_fallback` gates **`mode:"send"`** only. |
| One push per action item → morning spam when Pulse writes many `action` rows. | **One digest push per store run** (`tag = brain-action-<created_for_date>`), only for newly written `severity = 'action'` rows whose `brain_push_prefs.enabled` is true. |
| Auth hardening would break `settings.html` (`Bearer ${""}`) and left prefs writes oddly coupled without extending Plan 09's `settings_update`. | In-code auth accepts real service-role bearer / admin JWT / `x-cron-secret` and rejects forged unsigned `service_role` JWTs. Phase 3 fixes `settings.html` Bearer. `email_fallback` is an `ALTER` + Plan 09 `settings_update` / governor extension. Prefs toggles use admin `mode:"prefs"` on `send-push-notification` (**service_role upsert** inside the function — table still has zero authenticated writes). |
| Assumed raw `<script>` tags on `brain.html`, which fights Plan 10's **only** `index.js` + `pwa.js` shell. | Mount through Plan 10: add `#chat` panel + `index.js` lazy import; mount push prefs as a Usage-tab subsection via `usage.js` importing `push-prefs.js`. No extra script tags. |
| Could retire email after a smoke with `sent: 0` (no admin `push_subscriptions` row). | Flip `email_fallback` to `false` only when smoke `sent >= 1`. `sent: 0` / push error leaves email on and is recorded as incomplete proof. |
| `brain-ebay-pulse` runs `runAllSensors` before every mode today — a naive `chat` branch would scrape Pulse sensors on every question. | `mode:"chat"` branches **before** `runAllSensors` (same early-return pattern as Plan 09 `heartbeat`), after admin JWT auth + heavy governor check. |
| No Waves / Parallel letters, required `deno` "type check", and no SQL self-test / rollback / live chat smoke. | Wave table + `Parallel = A/B`, Node/`node --check` only, `brain-push-{selftest,check,rollback}.sql`, gated apply → deploy → push+chat smoke into `EVIDENCE.md`. |
| Gated phases waited on Cursor Auto; PROMPTS chained via `next.ps1 -Send`; prefs seed omitted Plan 07 `experiment` theme. | `**Auto-run-gated:** on` (Smojo CLI for 10–11); every phase uses `mark-phase.ps1 -Chain`; seed includes `experiment`. |

## Not this plan

- Building the Brain page shell (plan 10). This plan adds `push-prefs.js` + `chat.js` and wires them through Plan 10's `index.js` / `usage.js` / `#chat` panel only.
- Buyer replies (plan 12). Chat must not send buyer messages or select buyer PII.
- Qty, price, ads, title, or bundle writes. Chat must not call `brain-safe-act` act modes or any marketplace function.
- A new paid model vendor or `ai-generate` call. Chat builds replies from read tools + proposal inserts (deterministic; **heavy** class for the governor).
- Order pushes. Stripe's existing order push stays; auth must keep accepting its service-role bearer shape.
- Quiet hours (none — `AUTONOMY.md`).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan **10** Status starts with `Done` (page + mounts exist). Plan **09** Status starts with `Done` (`brain_settings`, `brainGovernor*.ts`, `settings_update` live). Phase 1 stops otherwise. |
| Migration | `supabase/migrations/20261223_brain_push_prefs.sql` (after Plan 09's `brain_settings`): table `public.brain_push_prefs` (`theme text unique`, `enabled boolean not null default true`) seeded with `stock_sync`, `multi_buy`, `listing_health`, `ads`, `soft_profit`, `revive`, `velocity`, `support`, `health`, `experiment` (all enabled); RLS copied from `20261117_brain_act_log.sql` (admin SELECT only, anon/PUBLIC revoked, service_role all — **zero** authenticated writes; prefs upserts go through the Edge function as `service_role`). `ALTER TABLE public.brain_settings ADD COLUMN IF NOT EXISTS email_fallback boolean not null default true`. |
| Who / what pushes | `target:"admin"` only for Brain. Severity **`action` only** (info/warn stay on bell + Today). Themes match the seed list; unknown theme → skip push (fail closed). |
| Digest | After store upsert (`ignoreDuplicates: true`), take the returned `dedupe_key` rows as `writtenKeys`, then `freshAction = rows.filter(r => writtenKeys.has(r.dedupe_key) && r.severity === 'action')` (re-runs write 0 keys → 0 pushes). If any survive the prefs gate, send **one** digest (`title` like `KK Brain — N action item(s)`, `url` `/pages/admin/brain.html#today`, `tag` `brain-action-<created_for_date>`, `themes: string[]` of enabled matched themes). Cron/themed Brain calls **force** `target:"admin"` (never `customers`/`all`). Await the push so JSON can include `push_error`; never fail the store on push failure. Light class. |
| Prefs fail-closed | Themed Brain push skipped when `brain_push_prefs` cannot be read or every matched theme is disabled. Order pushes (no theme / no themes list) still send after auth. |
| Auth | In-code on `send-push-notification`: real service-role bearer only (constant-time vs `SUPABASE_SERVICE_ROLE_KEY` — forged unsigned `{"role":"service_role"}` JWTs → `401`), admin JWT (settings + Brain prefs), or `x-cron-secret` (pulse). Add `[functions.send-push-notification] verify_jwt = false` in the same change. CORS allow-headers include `x-cron-secret`. Fix `pages/admin/settings.html` to send the signed-in session access token (leave `PRIVILEGED_ADMIN_ACTIONS_DISABLED` as-is). |
| Chat home | **`mode:"chat"` on `brain-ebay-pulse` only** — never a new Edge Function. Extend `Mode` with `"chat"` (preserve `preview`/`send`/`store` and any `score`/`evaluate`/`heartbeat`/`revive` modes already present). After top-level auth, if `mode === "chat"`: require admin JWT (cron secret → `403`/`401`), run `isHeavyAllowed`, handle tools, **return before `runAllSensors`** (Plan 09 heartbeat pattern). No cron entry. |
| Chat tools | Read allowlist only: `brain_notifications` (`id, theme, severity, sku, title, detail, propose, created_for_date, dismissed_at, acted_at`), `brain_decisions` / `v_brain_decisions_recent` (non-test), `brain_act_log` (no buyer PII columns), `brain_settings`, `brain_push_prefs`, plus score/experiment/revive views if present (fail open). **Never** select order/customer/reviewer PII. Write: one `proposed` decision via `brainLog.ts` (`actor: "chat"`, `usage_class: "heavy"`, optional `is_test`) and one linked bell row (`severity: "warn"`, `created_for_date` set — warn so chat proposals never enter the action digest). Refuse marketplace / `brain-safe-act` act imports. |
| Chat cost | **Heavy.** If governor says heavy paused (`usage_week_pct` null/unreadable/`>= 70`), return `usage_heavy_paused` and write nothing (still before sensors). |
| UI mounts | Honor Plan 10: `brain.html` keeps **only** `index.js` + `pwa.js` script tags. Add `#chat` tab/panel; `index.js` lazy-imports `chat.js`. Push prefs mount inside Usage via `usage.js` importing `push-prefs.js` (email_fallback toggle can sit beside it and call `settings_update`). |
| Email | `email_fallback` on `brain_settings` (default `true`). Extend Plan 09 `validateAndMergeSettingsPatch` + `settings_update` to accept `email_fallback?: boolean`. `mode:"send"` skips `sendPulseEmail` when false. Do not delete `sendPulseEmail`. Default if Justin shrugs: set false only after phase 11 smoke returns `sent >= 1`. |
| Plan 02 | Phase 12 updates `02-ebay-pulse/README.md` to the honest status. Stays Parked if push did not prove out (`sent < 1` or error). Never marked Done just because email is off. |
| Isolation | Workers never send a push, never deploy, never print VAPID / cron / service-role secrets. |

## Constraints & Security callouts

- Touches `send-push-notification/index.ts`, `supabase/config.toml` (one block), `brain-ebay-pulse/index.ts`, `brain-safe-act/index.ts` + `_shared/brainGovernorCore.ts` (`email_fallback` only), `pages/admin/settings.html` (Bearer fix only), `pages/admin/brain.html` (`#chat` panel only — no new script tags), `js/admin/brain/index.js` (register `#chat`), `js/admin/brain/usage.js` (mount prefs subsection), `js/admin/brain/push-prefs.js`, `js/admin/brain/chat.js`, migration `20261223_brain_push_prefs.sql`, SQL scripts, and plan docs.
- Does **not** edit `brainPulseSensors.ts`, `adminNav.js`, `pwa.js`, `sw.js` (click path already navigates), `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run Phases 5–7 or 10 beside another plan editing `brain-safe-act` / `brain-ebay-pulse` / `send-push-notification` / `index.js` / `usage.js` / `brain.html`.
- **Rollout order (gated, `Auto-run-gated: on`):** apply prefs migration + SQL self-test + RLS (10) → deploy three functions + 401 probes → admin smoke push + chat smoke + conditional `email_fallback` flip (11).

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Keep email as fallback or retire it? | Retire after phase 11 push smoke succeeds (`email_fallback = false`). Keep `sendPulseEmail` in repo |
| New `brain-chat` function? | **No** — `mode:"chat"` on `brain-ebay-pulse` (function cap) |

## Parallel chats

```text
OK:   Wave 3 (Parallel A): phases 3 + 4 together (2 chats)
OK:   Wave 5 (Parallel B): phases 8 + 9 together (2 chats)
NOT:  solo beside anything; two chats editing send-push-notification, brain-ebay-pulse, brain-safe-act, index.js, usage.js, or brain.html
```

## How to execute

1. Wait until plans **09** and **10** are `Done`. Leave Auto-chain off until promoted.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 11-push-and-chat"`. Smojo verifies 09+10 are `Done` and no conflicting shared-file plan is `Active`, sets `**Status:** Done (2026-12-08)`, `**Auto-chain:** off`, and `**Auto-run-gated:** on` across this README and indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/push-and-chat phase N` (one phase per chat; Waves 3 & 5 update `PHASES.md` atomically via `mark-phase.ps1`).
4. Phases 1–9 write files + Node/`node --check`; Phases 10–11 run sequentially (`solo`) using `brain-exec-sql.mjs`, `supabase functions deploy`, and admin smoke invokes, recording proofs in `EVIDENCE.md`.
5. Phase 14 sets Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` here, plus `Done (YYYY-MM-DD)` in `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#11-push-and-chat`](../INSPIRATION.md#11-push-and-chat). Sources: [`../inspiration/`](../inspiration/).


## Phase 1 findings

_Recorded 2026-12-08 by Smojo (phase 1, read-only inspection; no deploy, no push, no keys printed)._

- **Gate:** `09-trust-and-seatbelts` = `Done (2026-12-07)`, `10-brain-page` = `Done (2026-12-08)`. Promote gate met; this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md` all read **Active**. `**Auto-chain:** off` and `**Auto-run-gated:** on` preserved.
- **Callers of `send-push-notification`:** (1) `stripe-webhook/index.ts` ~L802 — `Authorization: Bearer <service role>`, body `{ title, body, url:"/pages/admin/lineItemsOrders.html", tag:"order-…", target:"admin" }`, **no theme**; (2) `pages/admin/settings.html` push composer (~L716–735), behind `PRIVILEGED_ADMIN_ACTIONS_DISABLED = true` (L651). No Brain caller yet.
- **Auth gap — partly closed already (drift from README "Why"):** the working tree carries an uncommitted **SECURITY-AUDIT F2 hotfix (2026-12-07)** in `send-push-notification/index.ts`: `authorizeCaller` accepts (a) exact `SUPABASE_SERVICE_ROLE_KEY` bearer (constant-time) or a legacy service-role JWT verified via `GET /auth/v1/admin/users` = 200 (forged unsigned JWT → 401), (b) `CRON_SECRET` via `x-cron-secret` or Bearer (constant-time), (c) admin JWT via `requireAdminJson`. CORS already allows `x-cron-secret`. A `dryRun:true` body returns auth/target/subscription count without sending. **Still missing for phase 3:** theme/themes prefs gate, forced `target:"admin"` for themed + cron calls (today `target` defaults to `"all"`), admin `mode:"prefs"`. Phase 3 should extend this hotfix, not rewrite it.
- **Empty Bearer on settings.html:** the **push send** path is already fixed by the hotfix (session `access_token`, L727–732). Other privileged actions in `settings.html` (L667, L705, L854, L881, L926) still send `Bearer ${""}` and are blocked by `PRIVILEGED_ADMIN_ACTIONS_DISABLED` — out of scope; leave as-is.
- **`supabase/config.toml`:** **no** `[functions.send-push-notification]` block (17 `[functions.*]` blocks total), although the hotfix comment assumes `verify_jwt = false`. Phase 3 adds the block.
- **Click path OK:** `sw.js` push handler stores `data.url` (L131); `notificationclick` (L146) navigates an open window or `openWindow(targetUrl)`. No `sw.js` edit needed.
- **Email path:** `_shared/brainPulseUtils.ts` `sendPulseEmail` (L123, Resend, `onboarding@resend.dev` sender) is called **only** from `brain-ebay-pulse` `mode:"send"` with `confirm:true` (~L633), after the `shouldSendPulse` gate. `email_fallback` gates that call only.
- **Pulse Mode union today:** `"preview" | "send" | "store" | "score" | "evaluate" | "heartbeat"` (index.ts L41). `heartbeat` returns before `runAllSensors` (L333–406); `score`/`evaluate` also branch before sensors (L412–430); sensors run at ~L478. No `revive` mode in the union yet — preserve whatever exists when adding `"chat"`. (`brain-ebay-pulse/index.ts` also has uncommitted working-tree edits — phase 6 must build on them.)
- **Plan 09 governor:** `_shared/brainGovernorCore.ts` exports `isHeavyAllowed` (L171), `parseGovernorSettings`, `validateAndMergeSettingsPatch` (L407); `_shared/brainGovernor.ts` exports `loadGovernorState`. `brain-safe-act` Mode includes `"settings_update"` (L70, handler ~L303–419, dispatch L1085–1089). Migration `20261222_brain_settings.sql` exists.
- **`20260315_pwa_push.sql`:** `push_subscriptions` (`id, endpoint unique, keys_p256dh, keys_auth, user_agent, is_active, is_admin, subscribed_at, last_push_at, created_at`), `push_notifications_log` (`title, body, url, image, tag, target, sent_count, failed_count`), `pwa_events`. Admin targeting = `is_active = true AND is_admin = true`.
- **Function cap:** 101 local `supabase/functions/*/index.ts` folders (cap ~100, HTTP 402 on 2026-12-05). **Locked: chat home = `mode:"chat"` on `brain-ebay-pulse`** — no new function folder, no new `config.toml` function entry for chat.
- **Migration prefix:** `20261223` is **free** (latest 202612xx = `20261222_brain_settings.sql`). **Locked:** `supabase/migrations/20261223_brain_push_prefs.sql`.
