# KK Brain support drafts — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/support-drafts phase N`.

Hard rules for every block: never call eBay, Amazon, or TikTok, never apply migrations or deploy, never spend money, never send a buyer message, never send a push, never commit or push to main, never print secrets or buyer text. Phases 6, 10, and 11 are gated: workers do not run them. Auto runs those with Justin's go.

---

## Phase 1 - Promote + findings

```text
Do KK brain/support-drafts phase 1. SOLO.

Read: this plan README + PHASES phase 1; supabase/functions/_shared/ebayUtils.ts scope list; supabase/functions/ebay-refresh-token/index.ts; the EBAY_SCOPES list in pages/admin/settings.html; ebay-webhook topic sets; docs/ebayAPI/ebayAPI_001.md section 3.3; docs/plans/brain/02-ebay-pulse/SUPPORT-DRAFT-HOOK.md; the orders_raw write in ebay-sync-orders; line_items_raw columns the sync actually writes. Count function folders only to choose the draft home. Do not call eBay and do not print tokens.

Do: If plan 10 or 11 is not Done, stop. Otherwise mark this plan and the indexes Active. Write Phase 1 findings: the scope strings you saw, the webhook topics, whether any message client exists, the order columns that are safe to put in a draft, and the draft home (new function only with a known cap margin; otherwise a mode on brain-ebay-pulse). Set can_read and can_send to unproven.

Exit when: findings are in the README with can_read and can_send unproven; indexes Active; phase 1 is Done.
Do not: call eBay; claim the API can send; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Drafts migration file

```text
Do KK brain/support-drafts phase 2.

Read: README + PHASES phase 2; supabase/migrations/20261117_brain_act_log.sql.

Do: One migration, next free prefix, creating public.brain_support_drafts. Columns: id uuid pk, source text not null check (source in ('paste','api')), external_id text null, order_ref text null, sku text null, buyer_text text not null, draft_text text not null, status text not null check (status in ('draft','approved','sent','copied','rejected')), decision_id uuid null, error text null, created_at timestamptz default now(), approved_at timestamptz null, sent_at timestamptz null. RLS on; revoke anon/public; authenticated SELECT only; admin select via COALESCE(public.is_admin(), false); service role all. No sample buyer text.

Exit when: the file matches that shape; phase 2 is Done.
Do not: apply it; insert a real message; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Paste-draft function

```text
Do KK brain/support-drafts phase 3.

Read: README findings (order columns and draft home) + PHASES phase 3; brainLog.ts; brainGovernor is not required to allow a draft.

Do: Add paste mode on the home phase 1 named. Admin JWT. Input is the pasted text plus an optional order ref. Load only the columns phase 1 listed from orders_raw, line_items_raw, and v_order_summary_plus. Fill a short chill-but-professional template (thanks, order ref, what the order row supports, the question restated, one next step). Do not call ai-generate or any new model. Insert status draft, a proposed decision, and a brain_notifications row theme support severity action. POST send-push-notification theme support target admin; if that fails, keep the draft. Drafts still run when acts_enabled is false. No eBay import.

Exit when: type check passes; grep shows no eBay client import in the new code; phase 3 is Done.
Do not: send a reply; call eBay; deploy; paste a real buyer message into the README; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Support tab

```text
Do KK brain/support-drafts phase 4.

Read: README + PHASES phase 4; pages/admin/brain.html; the paste request shape.

Do: Add js/admin/brain/support.js and one script tag on brain.html. Paste box, queue, editable draft text. Copy writes the draft to the clipboard and sets status copied. Approve sets status approved and does not send. Escape all text. Use a fake placeholder in comments, never a real message.

Exit when: node --check passes; there is no send call; phase 4 is Done.
Do not: call eBay; send; edit adminNav.js; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Capability notes

```text
Do KK brain/support-drafts phase 5.

Read: README findings + PHASES phase 5; docs/ebayAPI/ebayAPI_001.md section 3.3.

Do: Write CAPABILITY.md in this folder. List the scopes phase 1 found. Name one official read request and one official send request as hypotheses (for example a Trading message read and a Trading reply), and say both are unproven. Write the exact read-only call Auto may make in phase 6, with the token read from the existing eBay token store and never printed. If the scopes do not include messaging, say the check should record can_read false without guessing a workaround.

Exit when: the file says can_read and can_send are unproven; phase 5 is Done.
Do not: call eBay; add a scope; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Read-only capability check

```text
Do KK brain/support-drafts phase 6. SOLO.
Not dispatched to workers. Auto runs this with Justin's go: perform the single read-only official call in CAPABILITY.md, or record that the token has no messaging scope and skip the call. Set can_read and can_send in the plan README to true or false with the reason. can_send stays false unless a send-capable scope is actually present. Do not post a message, do not scrape, and do not print the token.
```

## Phase 7 - Ingest code or paste-only

```text
Do KK brain/support-drafts phase 7.

Read: README can_read line from phase 6 + PHASES phase 7; the paste mode from phase 3.

Do: If can_read is false, add an api mode that returns a plain reason and write in the README that ingest stays paste. If can_read is true, add a read-only poll that inserts drafts through the same path as paste, deduped on external_id, still with no send. Workers do not call eBay while writing this; the poll code is not executed here.

Exit when: the code matches can_read; type check passes; phase 7 is Done.
Do not: send; subscribe a webhook; execute the poll; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Send code or clipboard-only

```text
Do KK brain/support-drafts phase 8.

Read: README can_send line + PHASES phase 8; brainGovernor.ts; brainLog.ts.

Do: If can_send is false, do not add a send client. State in the README that copy is the only exit. If can_send is true, add a send mode that requires status approved, this click, acts_enabled true, and act type support_send enabled. Default that flag off. One message per call. Log a decision. If the governor cannot be read, refuse. Do not call the mode.

Exit when: the file matches can_send; support_send is not turned on; phase 8 is Done.
Do not: send; enable support_send; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Approve and copy buttons

```text
Do KK brain/support-drafts phase 9.

Read: README can_send + PHASES phase 9. Edit js/admin/brain/support.js only.

Do: Keep Approve and Copy. Render Send only when can_send is true and settings show support_send enabled. Send posts the send mode. Copy stays available either way. Do not click them against a real buyer. No buyer text in the repo.

Exit when: node --check passes; Send is absent from the UI path when can_send is false; phase 9 is Done.
Do not: send; edit brain.html; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Apply and deploy

```text
Do KK brain/support-drafts phase 10. SOLO.
Not dispatched to workers. Auto runs this with Justin's go: apply the brain_support_drafts migration, deploy the draft home, and record a 401 for an unauthenticated call. Do not send a buyer message and do not turn support_send on.
```

## Phase 11 - One-message smoke

```text
Do KK brain/support-drafts phase 11. SOLO.
Not dispatched to workers. Auto runs this with Justin's go. If can_send is false, Justin copies one draft and the row becomes copied. If can_send is true, Justin enables support_send and approves one real reply, and Auto confirms that single send. Write EVIDENCE.md with the draft id and status only. No buyer text. Do not send a second message.
```

## Phase 12 - Support runbook

```text
Do KK brain/support-drafts phase 12.

Read: README flags + EVIDENCE.md + PHASES phase 12.

Do: Write RUNBOOK.md: how to paste, when the only exit is copy, when send is allowed (approved, support_send on, kill switch on), and the PII rule (order details may be in the draft; evidence is id and status).

Exit when: the runbook exists; phase 12 is Done.
Do not: send; change scopes; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Indexes + plan close

```text
Do KK brain/support-drafts phase 13. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done and the smoke recorded an id and a status. Set Status Done (date) on this README, both plan indexes, and the roadmap row.

Exit when: those four statuses say Done (date); phase 13 is Done.
Do not: close without the smoke; enable auto-send.
Stop.
```
