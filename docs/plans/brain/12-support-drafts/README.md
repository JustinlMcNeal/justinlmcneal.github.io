# KK Brain — support drafts

**Goal:** Turn every buyer message into a chill-but-professional draft with this store's order context, notify Justin every time, and send only after he approves — or copy-to-clipboard when the official Message API cannot send.

**Done when:** Paste (and, if `can_read`, API ingest) creates a `brain_support_drafts` row + decision + `support` bell (+ push when Plan 11 prefs allow); Brain `#support` can approve / reject / copy; send runs only from `approved` via `brain-safe-act` `support_send` when `can_send` and the act flag are on; otherwise Copy is the only exit; `EVIDENCE.md` stores draft id + status only (never buyer text); nothing auto-sends.

**Status:** Done (2026-12-08)

**Auto-chain:** off

**Auto-run-gated:** off

**Gated phases:** 8, 12, 13

Phase 8 = read-only capability check. Phase 12 = apply + deploy + 401. Phase 13 = one-message smoke (may send one approved reply). Workers write files only. `Auto-run-gated` stays **off** because standing go does not cover a buyer send — Smojo waits for Justin's go at each gated phase.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · runbook [`RUNBOOK.md`](RUNBOOK.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · hook [`../02-ebay-pulse/SUPPORT-DRAFT-HOOK.md`](../02-ebay-pulse/SUPPORT-DRAFT-HOOK.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · page [`../10-brain-page/README.md`](../10-brain-page/README.md) · push [`../11-push-and-chat/README.md`](../11-push-and-chat/README.md) · seatbelts [`../09-trust-and-seatbelts/README.md`](../09-trust-and-seatbelts/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

No messaging client exists under `supabase/functions`. Repo OAuth scopes (`ebayUtils.ts`, `ebay-refresh-token`, `settings.html`) cover fulfillment / inventory / finances / account / marketing / analytics / notification subscription — **not** `commerce.message`. `ebay-webhook` is orders/cancels/refunds only. Official path today is eBay **Commerce Message API** (`https://api.ebay.com/commerce/message/v1`, scope `https://api.ebay.com/oauth/api_scope/commerce.message`). The project is over the ~100 Edge Function cap (`402` on 2026-12-05; ~102 local folders) — ENDGAME: **no plan adds a function**.

## What this rewrite fixes

| Gap in the stub | Fix |
|---|---|
| "New function if phase 1 finds room" fights the function cap and Plan 11's hard lock. | Draft/ingest home = `mode:"support"` on `brain-ebay-pulse`. Send = `mode:"support_send"` on `brain-safe-act`. Zero new functions. |
| Extra `<script>` on `brain.html` fights Plan 10's `index.js` + `pwa.js` only. | Add `#support` panel + `index.js` lazy import (same as Plan 11 `#chat`). |
| Vague Trading "hypothesis" for capability. | Lock Message API + `commerce.message` as the official read/send target; owner adds the scope himself. |
| Thin schema (no `is_test`, no conversation ids, no status guard, no queue view). | Full table + guard + `v_brain_support_queue` + SQL self-test/check/rollback. |
| No Waves / Parallel for `next.ps1`. | Wave table + `A`/`B` parallel groups. |
| Support bell still aimed at Orders. | `BELL_THEME_PAGES.support` → `/pages/admin/brain.html#support`. |
| PROMPTS chained via `next.ps1 -Send` only; gated blocks said "Cursor Auto"; How-to omitted Smojo promote. | Every phase uses `mark-phase.ps1 -Chain` (or `Blocked` without `-Chain`). Gated 8/12/13 wait for Justin's go (`Auto-run-gated` off). How-to uses one-command Smojo promote. |

## Not this plan

- Auto-send, auto-approve, or send that skips the decision log.
- Scraping Seller Hub / any HTML page.
- Adding OAuth scopes from this plan (Justin adds `commerce.message` himself).
- New Edge Function or `ai-generate` / new model vendor.
- Editing `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Hiding a message — every paste/ingest creates a bell row.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **09, 10, and 11** Status start with `Done` (`brain_settings` / governor, Brain page mounts, push prefs + `support` theme). Phase 1 stops otherwise. |
| Function homes | **`mode:"support"`** on `brain-ebay-pulse` (admin JWT; actions `paste` / `approve` / `reject` / `copy` / `ingest`; **before** `runAllSensors`; **light**; works when `acts_enabled` is false). **`mode:"support_send"`** always scaffolds on `brain-safe-act` (like ingest: ships in code, runtime-gated). |
| Official API | Commerce Message API v1. Read: `GET /commerce/message/v1/conversation`. Send: `POST /commerce/message/v1/send_message` with `conversationId` + `messageText`. Scope: `commerce.message`. Trading `AskSellerQuestion` stays docs-only folklore — not the v1 client. |
| Capability flags | `can_read` / `can_send` start **unproven**. Phase 8 sets each true/false with reason. `can_send` stays false unless the live user token actually carries `commerce.message` **and** a documented send probe is allowed by the owner go. Until Justin says the scope is on the app, phase 8 records false without inventing workarounds. |
| v1 ingest | Paste always. API `ingest` **always ships in code**; executes only when `can_read` (else plain reason). Dedupe on `(platform, external_id)`. Ingest must persist Message API `conversation_id`. No new webhook topic (poll/on-demand only). |
| Paste body | `{ action:"paste", buyer_text, order_ref?, sku?, conversation_id?, item_id?, is_test? }`. Optional `conversation_id` is required later for Send. |
| Voice / templates | Chill but professional. Pure `_shared/brainSupportCore.ts` templates: `general`, `where_is_order`, `shipping_eta`, `refund_no_promise` (never invents a refund the order row does not support). Keyword hand-off cues (refund threat / chargeback / attorney) keep severity `action` and ask Justin to take it — still never auto-send. |
| PII | Full order details already in DB may enter `order_context` + draft row (admin desk). Evidence, README samples, commits, and **decision `proposal`/`rationale`**: **id + template name + status only** — never buyer text, names, or addresses. |
| Schema | Migration `20261226_brain_support_drafts.sql`: table + status guard + `v_brain_support_queue` (`security_invoker`, `NOT is_test`). Columns: `id`, `source` (`paste`/`api`), `platform` (default `ebay`), `external_id`, `conversation_id`, `item_id`, `order_ref`, `sku`, `buyer_text`, `draft_text`, `order_context jsonb`, `status` (`draft`/`approved`/`sent`/`copied`/`rejected`/`expired`), `status_note`, `decision_id`, `notification_id`, `error`, `is_test`, timestamps, `approved_by`. Partial unique `(platform, external_id)` where `external_id` not null. RLS = act-log pattern (admin SELECT; service_role all; anon revoked). Status writes go through Edge modes (no authenticated UPDATE grant). |
| Status moves (draft row) | `draft → approved\|rejected\|copied\|expired`; `approved → sent\|copied\|rejected`; terminals: `sent`/`copied`/`rejected`/`expired`. |
| Decision map | paste/ingest → `insertDecision` **`proposed`** (`lever:'support'`, `usage_class:'light'`, `dedupe_key = support:<platform>:<external_id\|draft_id>`, rationale = template + draft id only). approve → `proposed→approved` + draft `approved`. reject from draft → `proposed→dismissed` + draft `rejected`. reject from approved → `approved→failed` + draft `rejected`. copy from draft → draft `copied` + `proposed→dismissed` (note `clipboard_copy`). copy from approved → draft `copied` + `approved→inconclusive` (note `clipboard_copy`). send → `approved→acted` + draft `sent`. Optional `is_test` on synthetic rows. |
| Notify | Insert `brain_notifications` `theme:'support'` `severity:'action'` with `decision_id`, then best-effort `send-push-notification` (`target:admin`, theme `support`, url `#support`). Push failure never drops the draft. |
| Governor / caps | Drafts ignore kill switch. **Send** always calls `checkActGate("support_send")` (fail-closed: unreadable, kill switch, flag off, **`daily_cap_unconfigured`**, cap reached). Cap key **`daily_caps.support_send = 5`** (required, not optional). No SQL seed of the flag — key stays **absent** until owner shallow-merges via `settings_update` (example: `{ act_type_enabled: { support_send: true }, daily_caps: { support_send: 5 } }`). Successful send writes one `brain_act_log` row (`act_type:'support_send'`, `status:'applied'`) so the cap counts. Runtime also refuses when README `can_send` is false (`can_send_false`) or `conversation_id` is null (`missing_conversation_id`). |
| UI | Plan 10 pattern: `#support` panel; `js/admin/brain/support.js` `mount(panel)`; `index.js` registers it. Paste form includes optional conversation id. Send disabled/hidden when `can_send` false, flag off, or `conversation_id` missing. `BELL_THEME_PAGES.support → /pages/admin/brain.html#support` only. |
| Do-not-list | Reply may discuss a DNL SKU the buyer already named. Draft must not propose relisting. |
| Order context | Only columns Phase 1 lists from `orders_raw` / `line_items_raw` / `v_order_summary_plus`. Never invent buyer email. |
| Platform column | Defaults `ebay`; ready for Amazon/TikTok later without a rewrite. |

## Downstream contract

- Stable `#support` route + bell deep-link.
- `act_type_enabled.support_send` + **`daily_caps.support_send` (int, default owner value `5`)** for Plan 09 `checkActGate`.
- `mode:"support"` / `mode:"support_send"` always present for later crew/mobile (Plan 38); runtime flags gate behavior.

## Constraints

- Workers never call eBay, never apply/deploy, never send buyer messages, never print tokens or buyer text, never push to `main`.
- Do not edit `brainPulseSensors.ts`, `ebay-manage-listing`, `ebay-manage-ads`.
- Do not run pulse/safe-act edit phases beside another plan editing those files.
- `Auto-run-gated` stays **off** (smoke may send one approved reply).

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| When will `commerce.message` be on the eBay app? | Justin adds it later; until then `can_read`/`can_send` stay false and Copy is the exit |
| Model for reply wording? | No new vendor — template core only |
| Arm a nightly ingest cron? | Not in this plan; on-demand `ingest` action only |

## Shared files

Touches `brain-ebay-pulse/index.ts` (`mode:"support"`), `brain-safe-act/index.ts` (`mode:"support_send"` + governor flag), `pages/admin/brain.html` (`#support` panel only), `js/admin/brain/index.js` (register), `js/shared/adminNav.js` (`BELL_THEME_PAGES.support` only). Adds `20261226_brain_support_drafts.sql`, `_shared/brainSupportCore.ts`, `_shared/brainSupport.ts`, `js/admin/brain/support.js`, SQL scripts, and plan docs.

## Parallel chats

```text
OK:   Wave 3 (A): 3+4+5; Wave 7 (B): 9+10 — disjoint files
NOT:  solo beside anything; two chats on brain-ebay-pulse, brain-safe-act, index.js, or brain.html
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** off. It leaves **Auto-run-gated** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/brain-support-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports under `supabase/functions/`.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS/self-test patterns match Plans 06–09 (`--expect-error brain_support_selftest_passed`).
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `js/admin/brain/index.js`, `pages/admin/brain.html`, `js/shared/adminNav.js`. Serialize with Plans 10/11 while those are Active.
- Reserved migration prefix `20261226`. Phase 1 confirms it is free. Do not take Plan 13's `20261225`.
- Theme `support` stays on `PulseItem` / `THEME_LEVERS` (Plan 11) and `BELL_THEME_PAGES.support` → `#support`.
- `insertDecision` only `proposed`/`approved` starts; later moves use Plan 05 helpers. No buyer text in decision rationale. Never DELETE `brain_decisions`.

## How to execute

1. Wait until plans **09**, **10**, and **11** are `Done`. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 12-support-drafts"`. Smojo verifies 09+10+11 are `Done` and no conflicting shared-file plan is `Active`, sets `**Status:** Done (2026-12-08)` and `**Auto-chain:** off` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/support-drafts phase N` (one phase per chat; Waves 3 & 7 update `PHASES.md` atomically via `mark-phase.ps1`).
4. **Auto-run-gated:** off. Smojo stops at gated phases 8, 12, 13 for Justin's go in that chat. After go, run the local CLI in the PROMPTS block (phase 12: `brain-exec-sql` + deploy; phase 13: one-message smoke).
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Planning-time notes (phase 1 re-verifies)

- No Message API client in repo today; scopes omit `commerce.message`.
- Owner (2026-12-06): Justin adds the messaging scope himself later.
- Fulfillment payloads in this repo do not store buyer email.

## Inspiration

Soft only. Steal list: [`../INSPIRATION.md#12-support-drafts`](../INSPIRATION.md#12-support-drafts) (Instant Answers / Returns Desk / Hand-Off — all stay approval-queued).

## Phase 1 findings

_2026-12-08 — Smojo (phase 1, read-only; no eBay calls, no tokens read)._

- **Depends:** 09 `Done (2026-12-07)`, 10 `Done (2026-12-08)`, 11 `Done (2026-12-08)`. Indexes (`docs/plans/README.md`, `docs/plans/brain/README.md`, `docs/plans/roadmap.md`) + this README = **Active**; **Auto-chain:** off; **Auto-run-gated:** off.
- **Scopes today:** `_shared/ebayUtils.ts` + `ebay-refresh-token` = `api_scope`, `sell.fulfillment`, `sell.inventory`, `sell.finances`, `sell.account`, `sell.account.readonly`, `sell.marketing` (+ `sell.analytics.readonly` in refresh). `settings.html` EBAY_SCOPES adds `commerce.notification.subscription`. **`commerce.message` is absent everywhere.**
- **Webhook topics (`ebay-webhook`):** ingest `ORDER_CONFIRMATION`, `MARKETPLACE_ORDER_CREATED`, `MARKETPLACE_ORDER_PAID`; cancel/refund `MARKETPLACE_ORDER_CANCELLED`/`CANCELED`, `ORDER_CANCELLED`/`CANCELED`, `MARKETPLACE_ORDER_UPDATED`, `MARKETPLACE_ORDER_REFUNDED`, `MARKETPLACE_REFUND_CREATED` (+ substring CANCEL/REFUND/RETURN/DISPUTE). No message topic.
- **Message client:** none — zero hits for `commerce/message` / `commerce.message` / `send_message` under `supabase/functions`.
- **Safe order columns for drafts (written by `ebay-sync-orders`):** `orders_raw`: `stripe_checkout_session_id` (`ebay_api_<orderId>`), `kk_order_id` (`EBAY-<orderId>`), `first_name`, `last_name`, `city`, `state`, `zip`, `country`, `order_date`, `total_paid_cents`, `subtotal_paid_cents`, `tax_cents`, `shipping_paid_cents`, `total_items` (+ label/fulfillment status from `orderFulfillmentStatus`). `email` is always `""` — **never invent buyer email**. `line_items_raw`: `product_id`, `product_name`, `variant`, `variant_sku`, `variant_title`, `quantity`, `unit_price_cents`, `post_discount_unit_price_cents`, `order_date`. Street address exists but stays out of templates.
- **Function cap:** 101 function folders (excl. `_shared`) — no new function. Homes locked: `brain-ebay-pulse` `mode:"support"` + `brain-safe-act` `mode:"support_send"`.
- **Plan 10/11 contracts:** `js/admin/brain/index.js` lazy-import map (`chat` = plan 11 precedent) → phase 7 adds `support: () => import("./support.js")`. `brainLogCore.ts` already maps theme `support`. `adminNav.js` `BELL_THEME_PAGES.support` still → `/pages/admin/lineItemsOrders.html` (phase 7 repoints to `#support`).
- **Migration prefix:** `20261224` is **taken** (`20261224_push_subs_lockdown.sql`). Plan 13 holds `20261225`. Bumped this plan to **`20261226_brain_support_drafts.sql`** (free; latest file is `20261224`). README/PHASES/PROMPTS updated.
- **Capability:** `can_read` = **unproven**, `can_send` = **unproven** (phase 8 decides; scope absent today, so expect false until Justin adds `commerce.message`).


## Owner approval — phase 8 (2026-12-08)

- Owner approved gated **phase 8** on 2026-12-08 ("go plan 12 phase 8, copy-paste mode for now").
- **Copy-paste mode chosen for now:** Justin pastes buyer messages into Brain #support; no API ingest.
- commerce.message scope is **missing** from the eBay token/app, so the read-only Message API probe is **skipped by design**. Phase 8 records can_read=false / can_send=false with that reason, without calling eBay.
- **No scope edits.** Adding commerce.message later is a separate owner decision for Justin.
- **Auto-run-gated:** off stays off: gated phases 12 and 13 still wait for Justin's go.

## Capability flags (phase 8)

_2026-12-08 — Smojo (phase 8, gated, owner go "copy-paste mode for now"; no eBay calls, no tokens read, no scope edits)._

| Flag | Value | Reason |
|---|---|---|
| `can_read` | **false** | `commerce.message` scope absent from the eBay app/token (0 hits under `supabase/functions` + `pages`; owner confirmed missing). Read-only Message API probe skipped by design per CAPABILITY.md step 1. |
| `can_send` | **false** | Same: `commerce.message` absent, so no send-capable token. No send probed. |

- **Mode:** copy-paste. Justin pastes buyer messages into Brain `#support`; Copy is the only exit. API `ingest` (phase 9) and `support_send` (phase 10) still ship in code but refuse at runtime (`can_read` false / `can_send_false`).
- **Re-check:** after Justin adds `commerce.message` to the eBay app and re-consents (separate owner decision), re-run the CAPABILITY.md probe to flip these.
