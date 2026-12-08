# KK Brain support drafts — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/support-drafts phase N`.

Hard rules for every block: no marketplace write and no buyer send unless this block is gated phase 13 with Justin's explicit go; no spend; no secrets (`.env`, `bots.json`, tokens, passwords); no `supabase db push`; no `supabase functions download` in the repo root; no push to main from a worker; no Deno requirement (it is not installed); no new Edge Function. Workers do not apply SQL, deploy, or schedule cron. Gated phases **8, 12, 13** wait for Justin's go (`**Auto-run-gated:** off` — standing go does not cover a possible buyer send). Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports under `supabase/functions/`. Prove behavior with `node scripts/brain/brain-support-selftest.mjs`.
---

## Phase 1 - Promote + findings

```text
Do KK brain/support-drafts phase 1. SOLO.

Read: this plan README + PHASES phase 1; ENDGAME function-cap lock; docs/plans/brain/02-ebay-pulse/SUPPORT-DRAFT-HOOK.md; supabase/functions/_shared/ebayUtils.ts scopes; ebay-refresh-token; pages/admin/settings.html EBAY_SCOPES; ebay-webhook topics; docs/ebayAPI/ebayAPI_001.md §3.3; ebay-sync-orders orders_raw/line_items_raw writes; plan 09/10/11 README Status + mount/push contracts; count supabase/functions folders; confirm migration prefix 20261224 unused.

Do: If plan 09, 10, or 11 Status does not start with Done, stop and leave Not started. Otherwise mark this README + docs/plans/README.md + docs/plans/brain/README.md + roadmap Active; set **Auto-chain:** on and leave **Auto-run-gated:** off. Append "## Phase 1 findings": scope strings, webhook topics, no message client, safe order columns for drafts, locked homes (pulse mode support + safe-act support_send), free 20261224, can_read/can_send = unproven.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged.

Exit when: findings written; indexes Active iff deps Done; phase 1 Done.
Do not: call eBay; claim send works; print tokens; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Schema, guard & queue view

```text
Do KK brain/support-drafts phase 2. SOLO.

Read: README Decisions schema lock + PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql; 20261208_brain_decisions.sql (view/security_invoker pattern).

Do: Write supabase/migrations/20261224_brain_support_drafts.sql (NOT APPLIED, idempotent): public.brain_support_drafts with README columns (source paste|api, platform default ebay, external_id, conversation_id, item_id, order_ref, sku, buyer_text, draft_text, order_context jsonb default {}, status draft|approved|sent|copied|rejected|expired, status_note, decision_id, notification_id, error, is_test default false, timestamps, approved_by); partial unique (platform, external_id) where external_id is not null; BEFORE trigger rejecting illegal status moves per README; v_brain_support_queue security_invoker NOT is_test open statuses draft|approved; RLS act-log pattern; revoke anon/PUBLIC. No sample buyer text.

Exit when: file matches locks; phase 2 Done.
Do not: apply; insert a real message; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Template core & Node self-test

```text
Do KK brain/support-drafts phase 3. Parallel group A (own files: supabase/functions/_shared/brainSupportCore.ts and scripts/brain/brain-support-selftest.mjs only).

Read: README voice/templates lock + PHASES phase 3.

Do: Write erasable brainSupportCore.ts (no enum/namespace/parameter properties; zero Deno/URL/node:* imports) + brain-support-selftest.mjs. Implement templates general, where_is_order, shipping_eta, refund_no_promise; pickTemplate heuristic; handOffCue boolean for threat/chargeback/attorney keywords; fillTemplate from order_context fields only; never invent a refund. Run node scripts/brain/brain-support-selftest.mjs.

Exit when: self-test exits 0; phase 3 Done.
Do not: call eBay; import Deno in core; deploy; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - SQL self-test, check & rollback

```text
Do KK brain/support-drafts phase 4. Parallel group A (own files: scripts/supabase/brain-support-selftest.sql, brain-support-check.sql, brain-support-rollback.sql only).

Read: PHASES phase 4; migration 20261224 file from phase 2.

Do: selftest.sql — one DO block asserting illegal status move fails, duplicate (platform,external_id) ignored/blocked, anon has no SELECT, queue view hides is_test, ending RAISE EXCEPTION 'brain_support_selftest_passed'. check.sql — SELECT-only drift. rollback.sql — drop view/triggers/table in reverse order.

Exit when: three files exist; check is SELECT-only; phase 4 Done.
Do not: run on live; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Capability doc

```text
Do KK brain/support-drafts phase 5. Parallel group A (own file: docs/plans/brain/12-support-drafts/CAPABILITY.md only).

Read: README findings + PHASES phase 5; Message API lock (commerce.message, GET conversation, POST send_message).

Do: Write CAPABILITY.md listing current repo scopes, the official read and send endpoints, the exact read-only phase-8 probe (token from existing store, never printed), and that can_read/can_send stay unproven until that probe. If commerce.message is absent from scopes, say phase 8 records false without guessing a Trading workaround. Owner adds the scope himself — this plan does not edit ebayUtils scopes.

Exit when: file exists and says unproven; phase 5 Done.
Do not: call eBay; add a scope; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Pulse mode support wire

```text
Do KK brain/support-drafts phase 6. SOLO.

Read: README + PHASES phase 6; brain-ebay-pulse/index.ts Mode union; _shared/brainLog.ts; brainSupportCore.ts; Plan 11 chat early-return pattern.

Do: Add _shared/brainSupport.ts (explicit .ts imports; wraps core + DB insert helpers). In brain-ebay-pulse/index.ts add Mode "support". After auth, before runAllSensors: require admin JWT; switch body.action paste|approve|reject|copy. Paste accepts buyer_text plus optional conversation_id, order_ref, sku, item_id, is_test; loads Phase-1 order columns into order_context; fills template; inserts draft; insertDecision status proposed lever support usage_class light dedupe_key support:<platform>:<external_id|draft_id> with rationale = template name + draft id only (never buyer_text); support/action bell with decision_id + created_for_date; best-effort send-push-notification theme support url #support (failure keeps draft). Approve/reject/copy follow README decision map + draft status moves. Light class; works when acts_enabled false. No Message API client import yet. Preserve existing modes.

Exit when: support branch returns before sensors; node brain-support-selftest.mjs exits 0; grep shows no send_message client in this phase's code; phase 6 Done.
Do not: deploy; call eBay; invent decision statuses; put buyer text in decisions; add ingest/send; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Support tab + deep-link

```text
Do KK brain/support-drafts phase 7. SOLO.

Read: README + PHASES phase 7; pages/admin/brain.html; js/admin/brain/index.js; js/admin/brain/chat.js mount pattern; js/shared/adminNav.js BELL_THEME_PAGES.

Do: Add #support panel to brain.html (no new script tags). Register lazy import in index.js. Implement js/admin/brain/support.js mount(panel): paste box with optional conversation id field, queue from v_brain_support_queue (fallback table NOT is_test), editable draft, Approve/Reject/Copy via pulse mode support. Escape all DB strings. isMissingRelation-friendly empty states. Change ONLY BELL_THEME_PAGES.support to /pages/admin/brain.html#support. Do not render Send yet.

Exit when: node --check passes on support.js and index.js; Send absent; conversation id field present; phase 7 Done.
Do not: send; edit Confirm/Undo handlers; put buyer text in repo; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Read-only capability check (GATED)

```text
Do KK brain/support-drafts phase 8. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat (standing go does not cover Message API probes).

Read: CAPABILITY.md + README capability flags + PHASES phase 8.

Do: Follow CAPABILITY.md. If commerce.message is not on the live token, set can_read=false and can_send=false with that reason and do not call eBay. If present, perform the single read-only conversation list/get probe and set flags from the result; can_send stays false unless the owner go explicitly allows a send-capable conclusion from the same scope. Write flags into the plan README. Never post a message, never scrape, never print the token.

Exit when: flags written with reasons; phase 8 Done.
Do not: send a buyer message; scrape Seller Hub; print tokens; add OAuth scopes in code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). On hard failure run the same without -Chain and Status "Blocked (<reason>)".
Then stop.
```

## Phase 9 - Ingest path (or paste-only)

```text
Do KK brain/support-drafts phase 9. Parallel group B (own files: _shared/brainSupport.ts and brain-ebay-pulse support/ingest branch only — do not edit brain-safe-act).

Read: README can_read from phase 8 + PHASES phase 9.

Do: Always add action ingest on pulse. If can_read is false: return a plain reason. If true: add read-only Message API poll helper that inserts through the same paste path, persists conversation_id, deduped on (platform, external_id). Do not execute the poll in this phase.

Exit when: ingest action exists and is runtime-gated; Node self-test still 0; phase 9 Done.
Do not: send; subscribe a webhook topic; execute the poll; edit safe-act; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Send path (or clipboard-only)

```text
Do KK brain/support-drafts phase 10. Parallel group B (own files: brain-safe-act/index.ts support_send branch + governor flag wiring only — do not edit brain-ebay-pulse).

Read: README can_send + PHASES phase 10; brainGovernor*.ts; brainLog.ts.

Do: Always add mode support_send on brain-safe-act. Runtime requires: draft status approved, admin userId, README can_send true, non-null conversation_id, checkActGate("support_send") (act_type_enabled.support_send + daily_caps.support_send int — refuse daily_cap_unconfigured / kill_switch_off / act_type_disabled / settings_unavailable / daily_cap_reached), then one POST send_message with conversationId; transitionDecision approved→acted; insert brain_act_log act_type support_send status applied. Also refuse can_send_false and missing_conversation_id. Do not enable flags (leave keys absent — no SQL seed; owner shallow-merges later). Do not call the mode.

Exit when: mode exists; flags stay absent/off; phase 10 Done.
Do not: send live; enable flags; wipe jsonb maps; edit pulse; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Send button UI

```text
Do KK brain/support-drafts phase 11. SOLO.

Read: README can_send + PHASES phase 11. Edit js/admin/brain/support.js only.

Do: Keep Approve / Reject / Copy. Render Send only when can_send is true, act_type_enabled.support_send is true, and the selected row has conversation_id; Send posts brain-safe-act mode support_send. Copy stays available either way. Do not click against a real buyer. No buyer text in the repo.

Exit when: node --check passes; Send absent when can_send false, flag off, or conversation_id missing; phase 11 Done.
Do not: send; edit brain.html; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Apply + deploy + 401 (GATED)

```text
Do KK brain/support-drafts phase 12. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat.

Read: PHASES phase 12; migration 20261224; scripts/supabase/brain-support-*.sql; supabase/config.toml.

Do:
1. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261224_brain_support_drafts.sql` (never `supabase db push`).
2. `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-support-selftest.sql --expect-error brain_support_selftest_passed`.
3. RLS/anon audit as in check.sql; security advisor clean (0 new warnings).
4. Deploy `brain-ebay-pulse` and `brain-safe-act` with `--project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (function count unchanged; never `functions download` in repo root).
5. Unauthenticated POST and forged unsigned `service_role` JWT → 401 on both functions; record in EVIDENCE.md.
Do not: send a buyer message; enable `support_send` / `daily_caps` keys.

Exit when: table live; self-test rolled back; 401s recorded; phase 12 Done.
On hard failure: `mark-phase.ps1 -Plan brain/12-support-drafts -Phase 12 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - One-message smoke (GATED)

```text
Do KK brain/support-drafts phase 13. SOLO.
**Auto-run-gated:** off — wait for Justin's explicit go (standing go does NOT cover a buyer send).

Read: README can_send + PHASES phase 13.

Do: Paste one draft (prefer `is_test` true; include `conversation_id` if testing send). If `can_send` is false: Justin copies → status `copied`. If `can_send` is true: Justin shallow-merges `settings_update` `{ act_type_enabled:{support_send:true}, daily_caps:{support_send:5} }` (changed keys only), approves, confirm one `send_message`, then disable `support_send` the same way. Write EVIDENCE.md with draft id + status only — never buyer text. Do not send a second message.

Exit when: evidence has id+status, zero buyer text; phase 13 Done.
On hard failure: Blocked without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 - Support runbook

```text
Do KK brain/support-drafts phase 14. Parallel X (own file: docs/plans/brain/12-support-drafts/RUNBOOK.md only).

Read: README flags + EVIDENCE.md + PHASES phase 14.

Do: Write RUNBOOK.md covering paste vs ingest, approve/reject/copy, when Send appears, governor flags, PII rules, capability re-check, and link it from the plan README.

Exit when: runbook exists and is linked; phase 14 Done.
Do not: send; change scopes; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 15 - Indexes + plan close

```text
Do KK brain/support-drafts phase 15. SOLO.

Read: README + PHASES + EVIDENCE.md + RUNBOOK.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1–14 Done and smoke recorded id+status. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README; Done (date) on both plan indexes and the roadmap row. Leave **Auto-run-gated** unchanged.

Exit when: those four statuses say Done (date); phase 15 Done.
Do not: close without smoke; enable auto-send.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/12-support-drafts -Phase 15 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
