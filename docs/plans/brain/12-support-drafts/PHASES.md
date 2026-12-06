# KK Brain support drafts — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 6, 10, and 11 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Phases 3, 7, and 8 share the draft function file. They are sequenced, so they may use the letter F.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | - | solo | Require plans 10 and 11 Done. Re-read ebayUtils.ts and ebay-refresh-token scopes, pages/admin/settings.html scope list, ebay-webhook topic sets, docs/ebayAPI/ebayAPI_001.md section 3.3, SUPPORT-DRAFT-HOOK.md, and orders_raw writes in ebay-sync-orders. Record can_read and can_send as unproven. Name the draft home (new function only with cap room, else a mode on brain-ebay-pulse). List real order columns for context. Mark indexes Active | README findings quote the scope list and the webhook topics from the files; indexes Active; phase 1 Done | Call eBay; claim send works; print tokens; promote if 10 or 11 is not Done |
| 2 | Drafts migration file | Not started | 1 | D | Add brain_support_drafts: source text (paste or api), external_id, order_ref, sku, buyer_text, draft_text, status check (draft, approved, sent, copied, rejected), decision_id, timestamps, error. RLS copied from 20261117_brain_act_log.sql. No sample buyer text | File exists; status check and RLS match; phase 2 Done | Apply it; insert a real message |
| 3 | Paste-draft function | Not started | 2 | F | In the home phase 1 named, add a paste mode. Admin JWT. Load order context from the columns phase 1 listed (orders_raw, line_items_raw, v_order_summary_plus). Build a chill-but-professional template draft. No model vendor and no call to ai-generate. Insert the row status draft, a decision via brainLog.ts, and a brain_notifications row theme support severity action. Then ask send-push-notification with theme support; a push failure still leaves the draft. Light usage. Drafts work even when acts_enabled is false | Code written; type check passes; no eBay import; phase 3 Done | Send a reply; call eBay; deploy; put buyer text in the README |
| 4 | Support tab | Not started | 3 | U | Add js/admin/brain/support.js and a script tag on brain.html. Paste box, queue list, editable draft, Copy button that sets status copied. Approve sets status approved and does not send. Escape text. This phase must not paste a real buyer message into git | node --check passes; copy does not call a send mode; phase 4 Done | Send; call eBay; edit adminNav.js |
| 5 | Capability notes | Not started | 1 | P | Write CAPABILITY.md: the official read and the official send hypothesis, the scopes the repo has today, and the exact read-only request Auto may try in phase 6. State that Trading message calls and Notification buyer-question topics are hypotheses until phase 6. No secrets | File exists and says both answers are unproven; phase 5 Done | Call eBay; add a scope |
| 6 | Read-only capability check | Not started | 5 | solo | Auto, owner go: one official read-only call named in CAPABILITY.md, or a documented refusal if the token lacks the scope. Record can_read and can_send in the README. can_send stays false unless a documented send-capable scope is actually on the token. Do not post a message | README has can_read and can_send as true or false with the reason; phase 6 Done | Send a buyer message; scrape; print the token |
| 7 | Ingest code or paste-only | Not started | 3, 6 | F | If can_read is false, write the README line that ingest stays paste and make the api mode return a reason. If can_read is true, add a read-only poll that inserts drafts the same way paste does, still with no send. Dedupe on external_id | Code matches the README flag; type check passes; phase 7 Done | Send; subscribe a new webhook topic; call eBay from a worker machine if you are not Auto |
| 8 | Send code or clipboard-only | Not started | 6, 7 | F | If can_send is false, do not add a send client. Copy remains the only way out, and say so in the README. If can_send is true, add a send mode that requires status approved, a fresh admin click, acts_enabled, and act type support_send (default off). Log a decision. One message per call. Refuse when the governor cannot be read | The file matches can_send; support_send is not enabled by this phase; phase 8 Done | Auto-send; send during this phase; enable the act type |
| 9 | Approve and copy buttons | Not started | 4, 8 | U | In support.js only: Approve, then Copy. Show Send only when the README says can_send and the settings flag support_send is on. Send posts the send mode. This phase does not click Send or Copy against a real buyer | node --check passes; Send is hidden when can_send is false; phase 9 Done | Send a message; edit brain.html; put PII in the repo |
| 10 | Apply and deploy | Not started | 2, 3, 8, 9 | solo | Auto, owner go: apply the drafts migration, deploy the draft home, confirm unauthenticated requests get 401. Do not send a buyer message | Table live with RLS; function deployed; phase 10 Done | Send; turn support_send on |
| 11 | One-message smoke | Not started | 10 | solo | Auto with Justin: if can_send is false, Justin copies one draft and the row becomes copied. If can_send is true, Justin turns support_send on and approves one real reply, then Auto confirms that single send. Evidence stores the draft id and status only | EVIDENCE.md has id and status and no buyer text; phase 11 Done | Send a second message; paste the buyer text into git |
| 12 | Support runbook | Not started | 11 | X | Write RUNBOOK.md: paste path, when copy is the only exit, when send is allowed, and the PII rule (full order details may be used in the draft; evidence stays id and status) | Runbook exists; phase 12 Done | Send; change scopes |
| 13 | Indexes + plan close | Not started | 12 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row | All four statuses are Done (date); phase 13 Done | Mark Done if the smoke is missing; turn on auto-send |

## Suggested three-chat sets

Phase 2 (D) and phase 5 (P) are different letters. The dispatcher runs the lower number first. Do not start phase 7 until phase 6 has written can_read.

**Solo:** 1, 6, 10, 11, 13

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
