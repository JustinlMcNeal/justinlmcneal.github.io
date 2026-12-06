# KK Brain — support drafts

**Goal:** Turn a buyer message into a chill-but-professional draft that uses this store's order context, tell Justin every time, and send only after he approves — or copy the draft if the official API cannot send.

**Done when:** A pasted buyer message becomes a `brain_support_drafts` row with order context, a decision row, and a `support` bell item; Justin can approve it on the Brain page; a push fires for that item when plan 11's theme pref allows; send runs only after approve and only if the gated capability check proved this account can send; otherwise Copy sets status `copied`; evidence records the draft id and status and not the buyer text; nothing sends itself.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 6, 10, 11

Phase 6 is a read-only official API check. Phase 10 applies and deploys. Phase 11 is the one-message smoke (copy, or a single approved send). Workers do not run them.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · hook [`../02-ebay-pulse/SUPPORT-DRAFT-HOOK.md`](../02-ebay-pulse/SUPPORT-DRAFT-HOOK.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · data gap [`../02-ebay-pulse/DATA-SOURCES.md`](../02-ebay-pulse/DATA-SOURCES.md)

## Why

There is no buyer-message client in `supabase/functions`. A search for `GetMyMessages`, `commerce.message`, and `sell.communication` hits nothing. The OAuth scopes requested in `supabase/functions/_shared/ebayUtils.ts`, `ebay-refresh-token`, and `pages/admin/settings.html` are fulfillment, inventory, finances, account, marketing, analytics read-only, and `commerce.notification.subscription`. `ebay-webhook` handles order, cancel, and refund topics, not a buyer question. `docs/ebayAPI/ebayAPI_001.md` section 3.3 lists `AskSellerQuestion` as a future idea ("log alert"), and it is not built. `ebay-sync-orders` writes `orders_raw` and notes that the Fulfillment API does not expose buyer email. Plan 02's hook already says: draft, notify, never auto-send, full order details allowed.

Phase 1 must re-read those files and write what it finds. Until phase 6, `can_read` and `can_send` stay unproven.

## Not this plan

- Auto-send, auto-approve, or a send that skips the decision log.
- Scraping Seller Hub or any eBay page.
- Adding an OAuth scope or a notification subscription without the gated check (phase 6 is read-only; it does not add scopes).
- Ending listings, repricing, or calling `brain-safe-act`.
- Using `ai-generate` (social captions, OpenAI). No new model vendor in this plan.
- Hiding a message. Every ingested or pasted message creates a bell row.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 10 and 11 Done (Brain page and push exist). |
| Voice | Chill but professional. Short. No refund promise the order row does not support. |
| PII | Full order details that the database already has may go into the draft. Evidence, README samples, and git commits do not contain buyer text, addresses, or names. |
| v1 ingest | Paste on the Support tab. API ingest is added only after phase 6 sets `can_read` true. |
| Send | Only from status `approved`, one message, admin click, kill switch on, act type `support_send` on. That act type stays off until Justin enables it for the smoke. If `can_send` is false, the only exit is copy-to-clipboard and status `copied`. |
| Drafts vs kill switch | A draft is not a marketplace act. Paste and draft still work when `acts_enabled` is false. Send does not. |
| Notify | Insert `brain_notifications` theme `support`, severity `action`, then call `send-push-notification` with theme `support`. A failed push does not drop the draft. |
| Decision log | Every draft and every send goes through `_shared/brainLog.ts`. |
| Usage | Support drafts are light (USAGE.md). They keep running at the 70% heavy throttle. |
| Do-not-list | A reply may discuss a do-not-list SKU the buyer already wrote about. The draft must not propose relisting it. |
| Function cap | Same rule as plan 11: new function only if phase 1 shows room; otherwise a mode on `brain-ebay-pulse`. |
| Order context | Only columns phase 1 lists from `orders_raw`, `line_items_raw`, and `v_order_summary_plus`. Do not invent a buyer email. |

## Constraints

- Workers never call eBay. Phase 6 and phase 11 are Auto, with Justin's go.
- Official APIs only. No scrape-to-anything.
- Template draft from order fields until a general text helper already in the repo is named by phase 1. Do not add one.
- RLS matches `20261117_brain_act_log.sql`: admin SELECT only, service role writes, anon revoked.
- Do not edit `adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Can eBay messages be sent through the API for this account? | Draft plus copy-to-clipboard until phase 6 proves send |
| Which model writes the reply wording? | No new vendor. A template filled from order context. `ai-generate` stays on social captions |

## Shared files

This plan adds the drafts migration and `js/admin/brain/support.js`, adds a script tag on `pages/admin/brain.html`, and edits either `brain-ebay-pulse` or a new `brain-support` function as phase 1 decides. It does not edit `js/shared/adminNav.js`, `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   Phase 2 (D) then later phases. Phases 7 and 8 share the draft file, so they run in order, not together.
NOT:  solo beside anything; two chats editing the draft function or brain.html
```

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/support-drafts phase N` — one phase per chat.
3. Phases 6, 10, and 11 wait for Justin's go.
4. Close sets Status Done (date) here, in both plan indexes, and on the roadmap row.

## Planning-time notes (phase 1 re-verifies)

Read on 2026-12-05, not a substitute for phase 1:

- No messaging client under `supabase/functions`.
- Scopes in code do not include a messaging scope.
- **Owner (2026-12-06): Justin will add the eBay messaging scope himself later.** Until he says it is added, phase 6 stays unrun and the plan stays on draft + copy-to-clipboard. Do not add scopes from this plan.
- `ebay-webhook` topic sets are orders, cancels, and refunds.
- `docs/ebayAPI/ebayAPI_001.md` treats `AskSellerQuestion` as not built.
- Buyer email is not on the Fulfillment order payload this repo stores.
