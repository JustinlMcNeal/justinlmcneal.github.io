# KK Brain support drafts — phases

**One-and-done.** Auto-chain starts off until promoted. `**Auto-run-gated:** off` — gated phases **8, 12, 13** wait for Justin's go in-chat (capability check, apply/deploy, one-message smoke; standing go does not cover a buyer send). Every phase marks via `mark-phase.ps1 -Chain` (or `Blocked` without `-Chain`). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats when `Parallel` matches. Shared pulse / safe-act / `index.js` / `brain.html` edits are `solo`.

| Parallel | Meaning |
|---|---|
| `A` | Wave 3: pure template core + Node test, SQL test/check/rollback, CAPABILITY.md |
| `B` | Wave 7: ingest path on pulse vs send path on safe-act (disjoint files) |
| `X` | Docs / runbook |
| `solo` | Schema, shared function/UI wires, gated live steps, close |

## Waves

| Wave | Phases | Why |
|---|---|---|
| Wave 1 | Phase 1 | Depends gate (09+10+11), scopes, homes, findings (`solo`) |
| Wave 2 | Phase 2 | Schema + guard + queue view contract (`solo`) |
| Wave 3 | Phases 3, 4, 5 | Disjoint: core+Node, SQL scripts, capability doc (`Parallel = A`) |
| Wave 4 | Phase 6 | Wire `mode:"support"` paste/approve/reject/copy on pulse (`solo`) |
| Wave 5 | Phase 7 | `#support` UI + index register + bell deep-link (`solo`) |
| Wave 6 | Phase 8 | Gated read-only capability check (`solo`) |
| Wave 7 | Phases 9, 10 | Ingest on pulse vs `support_send` on safe-act (`Parallel = B`) |
| Wave 8 | Phase 11 | Show Send only when allowed (`solo` UI) |
| Wave 9 | Phase 12 then 13 | Gated apply/deploy, then smoke — Smojo runs gated one-at-a-time after owner go (`solo`) |
| Wave 10 | Phase 14 | Runbook (`X`) |
| Wave 11 | Phase 15 | Indexes + close (`solo`) |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Done (2026-12-08) | - | solo | Require plans **09, 10, 11** Status start with `Done` (else leave Not started). Re-read scopes in `ebayUtils.ts` / `ebay-refresh-token` / `settings.html`, webhook topics, `SUPPORT-DRAFT-HOOK.md`, Message API notes, order columns actually written by `ebay-sync-orders`, Plan 10 mount rules, Plan 11 `support` push theme, function-folder count. Lock homes to pulse `support` + safe-act `support_send`. Confirm prefix `20261226` free. Append `## Phase 1 findings` (`can_read`/`can_send` = unproven). Mark indexes Active iff deps Done | Findings quote scopes, topics, order columns, homes, free prefix; indexes Active iff 09+10+11 Done; phase 1 Done | Call eBay; claim send works; print tokens; promote if deps missing |
| 2 | Schema, guard & queue view | Done (2026-12-08) | 1 | solo | Write `supabase/migrations/20261226_brain_support_drafts.sql` (`NOT APPLIED`, idempotent): table per README locks; status CHECK; BEFORE trigger rejecting illegal status moves; partial unique `(platform, external_id)`; `v_brain_support_queue` (`security_invoker`, `NOT is_test`, open = `draft`/`approved`); RLS act-log pattern; revoke anon/PUBLIC | File exists; guard + view + RLS present; no sample buyer text; phase 2 Done | Apply; insert real message |
| 3 | Template core & Node self-test | Done (2026-12-08) | 2 | A | Add erasable `_shared/brainSupportCore.ts` (zero Deno/URL/`node:*` imports) + `scripts/brain/brain-support-selftest.mjs`: templates `general` / `where_is_order` / `shipping_eta` / `refund_no_promise`; heuristic pick; hand-off keyword flag; never invent refunds; escape-safe fillers. Node 24 runs the test directly | `node scripts/brain/brain-support-selftest.mjs` exits 0; phase 3 Done | Call eBay; import Deno in core; deploy |
| 4 | SQL self-test, check & rollback | Done (2026-12-08) | 2 | A | Write `scripts/supabase/brain-support-{selftest,check,rollback}.sql`: self-test DO block (status guard, unique external_id, anon denial, `is_test` excluded from queue view) ending `RAISE EXCEPTION 'brain_support_selftest_passed'`; check SELECT-only; rollback drops view/triggers/table | Three files exist; check has zero writes; phase 4 Done | Run against live (gated 12 does) |
| 5 | Capability doc | Done (2026-12-08) | 1 | A | Write `CAPABILITY.md`: today's scopes; official Message API read + send URLs; exact read-only phase-8 probe (or skip if scope absent); state both flags unproven; note owner adds `commerce.message` himself | File says unproven; names one read probe; phase 5 Done | Call eBay; add a scope in code |
| 6 | Pulse `mode:"support"` wire | Done (2026-12-08) | 2, 3 | solo | Add `_shared/brainSupport.ts` (wraps core + DB helpers). In `brain-ebay-pulse/index.ts` add `"support"` to `Mode`. After auth, before sensors: admin JWT; actions `paste`\|`approve`\|`reject`\|`copy` (ingest later). Paste accepts optional `conversation_id`/`order_ref`/`sku`/`item_id`/`is_test`; load Phase-1 columns → template → draft + `insertDecision` **`proposed`** per README decision map (no buyer text in rationale) + support bell + best-effort push. Approve/reject/copy use README decision+draft moves. Light; works when kill switch off. No Message API import yet | Branch returns before sensors; self-test 0; zero send client; phase 6 Done | Deploy; call eBay; invent decision statuses; put buyer text in decisions |
| 7 | Support tab + deep-link | Done (2026-12-08) | 6 | solo | Add `#support` panel on `brain.html` (no new script tags). `index.js` lazy-imports `support.js`. `support.js` `mount`: paste box **with optional conversation id**, queue from `v_brain_support_queue` (fallback + `NOT is_test`), editable draft, Approve / Reject / Copy via pulse `mode:"support"`. Escape text. `BELL_THEME_PAGES.support` → `#support` only. Send absent | `node --check` passes; Send absent; conversation id field present; phase 7 Done | Send; edit Confirm/Undo; put PII in repo |
| 8 | Read-only capability check | Done (2026-12-08) | 5 | solo | Owner go (`Auto-run-gated` off): run CAPABILITY.md probe or record missing `commerce.message` without calling. Set README `can_read` / `can_send` true\|false with reason. `can_send` false unless scope present on live token | Flags written; phase 8 Done | Send a buyer message; scrape; print token; add scopes |
| 9 | Ingest path (runtime-gated) | Done (2026-12-08) | 6, 8 | B | **Always** add `action:"ingest"` on pulse. If `can_read` false: plain reason. If true: read-only Message API poll in `_shared/brainSupport.ts`, same paste insert path, persist `conversation_id`, dedupe `external_id`. Workers do not execute the poll | Ingest action exists; gated by flag; Node self-test 0; phase 9 Done | Send; subscribe webhook; execute poll here |
| 10 | Send path (always scaffold) | Done (2026-12-08) | 8 | B | **Always** add `brain-safe-act` `mode:"support_send"`. Runtime: require approved draft, admin click, README `can_send`, non-null `conversation_id`, `checkActGate("support_send")` (needs `act_type_enabled.support_send` + `daily_caps.support_send=5`), one `send_message`, `approved→acted`, `brain_act_log` `act_type:'support_send'` `applied`. Refuse `can_send_false` / `missing_conversation_id` / gate codes. Do **not** enable flags; no SQL seed | Mode exists; flags stay absent/off; phase 10 Done | Send live; enable flags; wipe jsonb maps; edit pulse |
| 11 | Send button UI | Done (2026-12-08) | 7, 10 | solo | In `support.js` only: show Send iff `can_send` and `support_send` flag on and row has `conversation_id`; posts `support_send`. Copy always available. Do not click against a real buyer | `node --check` passes; Send hidden when gated off/missing conversation; phase 11 Done | Send; edit `brain.html` |
| 12 | Apply + deploy + 401 | Done (2026-12-08) | 2, 4, 6, 9, 10, 11 | solo | Owner go: apply `20261226_…` via `brain-exec-sql.mjs`; run self-test expect `brain_support_selftest_passed`; deploy pulse + safe-act (function count unchanged); unauth + forged unsigned `service_role` → 401; record in `EVIDENCE.md` | Table live; self-test rolled back; 401s recorded; phase 12 Done | Send; enable `support_send`; `supabase db push` |
| 13 | One-message smoke | Done (2026-12-08) | 12 | solo | Owner go (not standing): paste synthetic/`is_test` (include `conversation_id` if testing send). If `can_send` false → Copy → `copied`. If true → Justin shallow-merges `{ act_type_enabled:{support_send:true}, daily_caps:{support_send:5} }`, approves, one send confirmed, then disables flag. `EVIDENCE.md` = id + status only | Evidence has id+status, zero buyer text; phase 13 Done | Second send; commit buyer text; wipe other act flags |
| 14 | Support runbook | Done (2026-12-08) | 13 | X | Write `RUNBOOK.md` + link from README: paste/ingest, copy vs send rules, flags, PII, how to re-check capability | Runbook exists; phase 14 Done | Send; change scopes |
| 15 | Indexes + close | Done (2026-12-08 — plan closed; indexes + roadmap Done) | 14 | solo | Confirm 1–14 Done + evidence. Set Status `Done (YYYY-MM-DD)` + `Auto-chain: off` here; Done on both indexes + roadmap | Four statuses Done (date); phase 15 Done | Close without smoke; enable auto-send |

## Suggested multi-chat sets

| Set | Phases | Notes |
|---|---|---|
| Wave 3 (`A`) | 3 + 4 + 5 | `brainSupportCore.ts`+Node, SQL trio, `CAPABILITY.md` |
| Wave 7 (`B`) | 9 + 10 | Pulse ingest vs safe-act send |

**Solo:** 1, 2, 6, 7, 8, 11, 12, 13, 15. **Docs:** 14.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
