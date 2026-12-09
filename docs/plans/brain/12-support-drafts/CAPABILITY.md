# KK Brain support drafts — capability

_2026-12-08 — Smojo (phase 5, docs only; no eBay calls, no tokens read, no scopes edited)._

## Status

| Flag | Value | Decided by |
|---|---|---|
| `can_read` | **false** (2026-12-08: commerce.message absent; probe skipped) | Phase 8 (gated, owner go) |
| `can_send` | **false** (2026-12-08: commerce.message absent) | Phase 8 (gated, owner go) |

Both flags stay **unproven** until the phase-8 probe below runs (or phase 8 records them false because the scope is missing). Nothing in this plan may treat either flag as true before then.

## Scopes in the repo today

| Source | Scopes |
|---|---|
| `supabase/functions/_shared/ebayUtils.ts` (`getAccessToken` refresh) | `api_scope`, `sell.fulfillment`, `sell.inventory`, `sell.finances`, `sell.account`, `sell.account.readonly`, `sell.marketing` |
| `supabase/functions/ebay-refresh-token/index.ts` | same base set + `sell.marketing` + `sell.analytics.readonly` (falls back to fewer on scope rejection) |
| `pages/admin/settings.html` `EBAY_SCOPES` (consent URL) | base set + `commerce.notification.subscription` + `sell.marketing` + `sell.analytics.readonly` |

**`https://api.ebay.com/oauth/api_scope/commerce.message` is absent everywhere.** Justin adds it to the eBay app + consent himself; this plan does **not** edit `ebayUtils.ts`, `ebay-refresh-token`, or `settings.html` scopes.

## Official API (Commerce Message API v1)

| Use | Method + URL | Scope |
|---|---|---|
| Read (list conversations) | `GET https://api.ebay.com/commerce/message/v1/conversation` | `commerce.message` |
| Send (reply in a conversation) | `POST https://api.ebay.com/commerce/message/v1/send_message` body `{ conversationId, messageText }` | `commerce.message` |

Trading `AskSellerQuestion` (docs/ebayAPI/ebayAPI_001.md) is a notification name only — **not** a v1 client and **not** a workaround.

## Phase-8 read-only probe (exactly one)

Precondition: Justin's go in the phase-8 chat (`Auto-run-gated` off).

1. **Scope check first (no network).** If Justin has not confirmed `commerce.message` is on the eBay app **and** re-consented, skip the call: record `can_read=false (commerce.message scope absent)` and `can_send=false (commerce.message scope absent)`. Do not guess a Trading or scraping workaround.
2. **Otherwise, one read call:** using the user token from the existing `marketplace_tokens` row (`platform='ebay'`, loaded server-side the same way as `getAccessToken`; **never printed, logged, or copied**), call
   `GET https://api.ebay.com/commerce/message/v1/conversation?conversation_type=FROM_MEMBERS&limit=1`
   - `200` → `can_read=true`. Record HTTP status + result count only — no buyer text, names, or ids beyond a count.
   - `401`/`403` (insufficient scope / invalid token) → `can_read=false` with the eBay error id only.
3. **`can_send`:** never probed with a real send. Set `can_send=true` only if the live token actually carries `commerce.message` (read probe 200) **and** Justin's go explicitly allows the phase-13 one-message smoke; otherwise `can_send=false` with reason. A real send happens only in gated phase 13.

Phase 8 writes both flags (true|false + reason) into the plan README.

## Not allowed

- Calling eBay outside gated phase 8 (read) / phase 13 (one approved send).
- Adding `commerce.message` (or any scope) in code from this plan.
- Printing tokens, buyer text, names, or addresses in evidence/docs.
