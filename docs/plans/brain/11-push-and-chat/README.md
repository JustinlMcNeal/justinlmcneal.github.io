# KK Brain — push and chat

**Goal:** Push action-level Brain items to Justin's admin devices, with a per-theme switch, and add an in-app chat that can read Brain data and file proposals without ever writing to a marketplace.

**Done when:** An action-level item can reach an admin push subscription when that theme is enabled; info items do not push; chat answers from Brain tables, can insert a proposal and a bell row, and refuses when weekly usage is missing or at least 70%; chat cannot call act or marketplace functions; one live admin push is recorded; `email_fallback` follows the owner default after that proof; plan 02's README says the honest delivery status.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 9, 10

Phase 9 deploys and applies SQL. Phase 10 sends one admin push. Workers do not run them.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · email path [`../02-ebay-pulse/EMAIL-PATH.md`](../02-ebay-pulse/EMAIL-PATH.md) · page [`../10-brain-page/README.md`](../10-brain-page/README.md)

## Why

`send-push-notification` already sends Web Push (`push_subscriptions`, VAPID). `stripe-webhook` calls it with the service-role bearer for new orders. The admin settings page calls it with the signed-in session. The function body does not check the caller, and `supabase/config.toml` has no `[functions.send-push-notification]` block. `sw.js` already opens `data.url` on click, so this plan does not need to change `js/shared/pwa.js` unless phase 1 finds the click path broken. Pulse email still goes out through Resend in `brainPulseUtils.ts` (`sendPulseEmail`). Plan 02 is Parked for email.

## Not this plan

- Building the Brain page shell (plan 10). This plan adds two modules and their script tags.
- Buyer replies (plan 12). Chat must not send buyer messages.
- Qty, price, ads, title, or bundle writes. Chat must not call `brain-safe-act` or any marketplace function.
- A new paid model vendor. Chat uses read-only queries plus proposal inserts. It does not call `ai-generate` (that function is social captions on OpenAI).
- Order pushes. Stripe's existing order push stays, with auth added so that caller still works.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan 10 Done (page exists). Plan 09's governor and settings table are already live. |
| Who gets Brain pushes | `target:"admin"` only. Customers are never the audience for Brain items. |
| What pushes | Severity `action` only. Info stays on the bell and the Today tab. |
| Prefs | Table `brain_push_prefs`, one row per theme (`stock_sync`, `multi_buy`, `listing_health`, `ads`, `soft_profit`, `revive`, `velocity`, `support`, `health`). Default enabled. A disabled theme does not push. If the prefs table cannot be read, themed Brain pushes do not send (fail closed). Order pushes have no theme and still send after auth. |
| Auth | In-code auth on `send-push-notification`: service-role bearer (stripe-webhook), admin JWT (settings page and Brain), or `x-cron-secret`. Add the `config.toml` block with `verify_jwt = false` only together with that in-code auth. |
| Chat home | Phase 1 counts deployed functions. A new `brain-chat` function is allowed only if that count is safely under the cap. If the cap is unknown, add `mode:"chat"` on `brain-ebay-pulse` instead. Auto's 402 on 2026-12-05 is why. |
| Chat tools | Read: notifications, decisions, act log, settings, push prefs, and score/experiment tables only if they exist. Write: a `brain_decisions` row with status `proposed` via `brainLog.ts`, and a `brain_notifications` row. Nothing else. |
| Chat cost | Heavy. If `usage_week_pct` is null or >= 70, chat returns `usage_heavy_paused` and does not call a model. |
| Email | Column `email_fallback` on `brain_settings`, default true until phase 10. Default if Justin shrugs: turn it off after the push smoke succeeds. Do not delete `sendPulseEmail`. |
| Plan 02 | Phase 11 updates `docs/plans/brain/02-ebay-pulse/README.md` to the honest status. It stays Parked if push did not prove out. It is not marked Done just because email is off. |
| Quiet hours | None (AUTONOMY). |

## Constraints

- Workers never send a push, never deploy, never print VAPID keys or the cron secret.
- Do not edit `brainPulseSensors.ts`, `brain-safe-act`, `adminNav.js`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not edit `pwa.js` or `sw.js` if phase 1 confirms notification click already navigates to `data.url`.
- Brain pushes that fail must not fail the Pulse store.
- Chat is admin-only. No cron entry for chat.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Keep email as fallback or retire it? | Retire email after the phase 10 push smoke succeeds (`email_fallback` false). Keep the code |
| New `brain-chat` function or a mode on `brain-ebay-pulse`? | Mode on `brain-ebay-pulse` when the function cap is unknown. New function only if phase 1 shows room under the cap |

## Shared files

This plan edits `supabase/functions/send-push-notification/index.ts`, `supabase/config.toml` (one block), `supabase/functions/brain-ebay-pulse/index.ts`, and `pages/admin/brain.html` (script tags only). It adds `js/admin/brain/push-prefs.js` and `js/admin/brain/chat.js`. It does not edit `js/shared/pwa.js`, `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads` unless phase 1 records that `sw.js` does not open the push URL.

## Parallel chats

```text
OK:   Phase 2 (D) is alone in its letter. Phase 7 (chat.js) starts only after phase 6.
NOT:  solo beside anything; two chats editing send-push-notification, brain-ebay-pulse, or brain.html
```

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/push-and-chat phase N` — one phase per chat.
3. Phases 9 and 10 wait for Justin's go.
4. Close sets Status Done (date) here, in both plan indexes, and on the roadmap row.
