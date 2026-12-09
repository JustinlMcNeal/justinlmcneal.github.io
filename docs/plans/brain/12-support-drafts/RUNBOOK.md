# KK Brain support drafts - runbook

_Plan 12 phase 14 (2026-12-08, Smojo). Docs only: nothing sent, nothing deployed, no scope changes. Matches README locks, `CAPABILITY.md`, and `EVIDENCE.md` (phases 12-13)._

## Current state

- Mode: **copy-paste**. `can_read` = **false**, `can_send` = **false** (phase 8: `commerce.message` scope absent on the eBay app/token).
- Live: table `brain_support_drafts` + queue view `v_brain_support_queue` (phase 12). Pulse `mode:"support"` and safe-act `mode:"support_send"` deployed.
- `brain_settings`: `act_type_enabled.support_send` and `daily_caps.support_send` are **absent** (send off).
- Code mirrors: `SUPPORT_CAN_READ = false` (`_shared/brainSupport.ts`), `SUPPORT_CAN_SEND = false` (`brain-safe-act/index.ts` and `js/admin/brain/support.js`).
- Smoke (phase 13): paste -> approve -> send refused `can_send_false` -> copy, all OK on an `is_test` row.

## Getting a buyer message in

| Path | When | How |
|---|---|---|
| **Paste** (default today) | Always works | Brain page `/pages/admin/brain.html#support`: paste the buyer text, optionally add order ref / SKU / item id / **conversation id** (needed only for a later Send). Calls pulse `mode:"support"` `action:"paste"` with your admin JWT. |
| **Ingest** (API) | Only when `can_read` = true | Pulse `mode:"support"` `action:"ingest"` reads Message API conversations (read-only, max 25, dedupe on `(platform, external_id)`, keeps `conversation_id`). Today it refuses with `can_read_false` **before** touching a token or eBay. On-demand only: no cron, no webhook topic. |

Each paste/ingest creates: one draft row (`status = draft`), one `proposed` decision (`lever:'support'`, rationale = template + draft id only), one `support` bell (`severity:'action'`), and a best-effort push (theme `support`, opens `#support`; skipped for `is_test`). Push failure never drops the draft. Drafts work even when the kill switch is off.

Templates (pure `_shared/brainSupportCore.ts`): `general`, `where_is_order`, `shipping_eta`, `refund_no_promise`. Refund threats / chargeback / attorney words set **hand-off**: the bell says "needs you" and you handle it personally. Drafts never promise a refund the order row does not support and never propose relisting a do-not-list SKU.

## Working the queue

`#support` lists open rows (`draft` / `approved`, `NOT is_test`). Draft text is editable before you act.

| Button | From | Draft becomes | Decision |
|---|---|---|---|
| **Approve** | draft | approved | proposed -> approved |
| **Reject** | draft | rejected | proposed -> dismissed |
| **Reject** | approved | rejected | approved -> failed |
| **Copy** | draft | copied | proposed -> dismissed (`clipboard_copy`) |
| **Copy** | approved | copied | approved -> inconclusive (`clipboard_copy`) |
| **Send** | approved | sent | approved -> acted |

Terminal: `sent` / `copied` / `rejected` / `expired`. A DB trigger rejects any other status move. Status writes only go through the Edge modes (no browser UPDATE grant).

## Copy vs Send

- **Copy is the exit today.** Copy the draft, paste it into the eBay message thread yourself, done. Copy is always available.
- **Send** button shows only when **all** are true: `can_send` mirror true, `act_type_enabled.support_send` = true, the row has a `conversation_id`, and the row is `approved`.
- Server re-checks everything (fail-closed) in `brain-safe-act` `mode:"support_send"`: approved draft, admin caller, `SUPPORT_CAN_SEND`, non-null `conversation_id`, then `checkActGate("support_send")`. Refusal codes: `draft_not_approved`, `can_send_false`, `missing_conversation_id`, `decision_unavailable`, gate codes (`settings_unavailable`, `kill_switch_off`, `act_type_disabled`, `daily_cap_unconfigured`, `daily_cap_reached`), `send_failed`.
- A send makes exactly one `POST /commerce/message/v1/send_message` and writes one `brain_act_log` row (`act_type:'support_send'`, `applied`) so the daily cap counts.
- **Nothing ever auto-sends or auto-approves.** Every send is a human click on an approved draft.

## Governor flags (Plan 09)

- Send needs both keys; neither is seeded by SQL. Owner shallow-merges via `brain-safe-act` `settings_update`:
  `{ act_type_enabled: { support_send: true }, daily_caps: { support_send: 5 } }`
- Missing cap = `daily_cap_unconfigured` (refuses). Kill switch off = sends refused; drafts still flow.
- To stop sending: merge `{ act_type_enabled: { support_send: false } }`. Do not wipe the whole jsonb maps (other act types live there).

## PII rules

- Buyer text, names, and order details may live in the draft row / `order_context` (admin-only desk, RLS: admin SELECT, service_role all, anon denied).
- **Never** in decisions (`proposal` / `rationale`), `EVIDENCE.md`, README samples, commits, logs, or chat: ids + template name + status only.
- Order context uses only Phase 1 columns. Buyer email is never stored by eBay sync, so never invent one. Street address stays out of templates.
- Test with synthetic text and `is_test = true` (excluded from the queue view, no push).

## Re-checking capability (turning on ingest / send)

1. **Justin** adds `https://api.ebay.com/oauth/api_scope/commerce.message` to the eBay app and re-consents (owner decision; this plan never edits scopes in code).
2. Gated re-check with Justin's go: run the one read-only probe in `CAPABILITY.md` (`GET /commerce/message/v1/conversation?conversation_type=FROM_MEMBERS&limit=1`). Record HTTP status + count only. Never print the token.
3. Probe 200 -> set README `can_read` = true; flip `SUPPORT_CAN_READ`; redeploy `brain-ebay-pulse` (`supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`).
4. For send: only with Justin's explicit go, set README `can_send` = true, flip `SUPPORT_CAN_SEND` in `brain-safe-act/index.ts` **and** `js/admin/brain/support.js`, redeploy `brain-safe-act`, then owner merges the governor flags above. First live send = one approved reply, logged in `EVIDENCE.md` as id + status only.
5. 401/403 -> keep flags false, record the eBay error id only. No Trading/scraping workarounds.

## Do not

- Auto-send, auto-approve, or send outside `brain-safe-act` `support_send`.
- Scrape Seller Hub or any HTML page; add a webhook topic or nightly ingest cron (not in this plan).
- Add a new Edge Function (function cap) or a new model vendor.
- Print tokens, `.env`, or buyer text anywhere outside the admin desk.
