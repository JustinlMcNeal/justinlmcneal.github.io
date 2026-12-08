# KK Brain policy guard — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/policy-guard phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/27-policy-guard-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/policy-guard phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 27; ARCHITECTURE.md (policy_warning); DO-NOT-LIST.md; CHANNELS.md; supabase/functions/_shared/ebayDoNotList.ts; look for _shared/siteBackorderGuard.ts; docs/ebayAPI/ebayAPI_001.md (listing_violation_summary and seller_standards_profile); supabase/functions/brain-safe-act/index.ts auth; confirm brainLog.ts and brain_settings exist. Confirm there is no supabase/functions/ebay-compliance-check.

Do: If plan 05 or 09 is not Done, stop and leave this plan Not started. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Under "Phase 1 findings" record: the fail-open return in ebayDoNotList.ts; whether site_only_backorder and siteBackorderGuard.ts exist; the token helper file or that none exists; the function entry count.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: call eBay; add a function; edit the fail-open helper; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Guard decision memo

```text
Do KK brain/policy-guard phase 2.

Read: README locks; PHASES phase 2; ARCHITECTURE.md event row for policy_warning.

Do: Write DECISION.md. State block vs warn, no blanket freeze, fail closed on lookup error, paste before any official call, no new function, usage class light, and that acts_enabled is never flipped here.

Exit when: DECISION.md matches the README; phase 2 is Done.
Do not: hard-code patterns in TypeScript; deploy; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Rules table

```text
Do KK brain/policy-guard phase 3.

Read: README; PHASES phase 3; supabase/migrations/20261117_brain_act_log.sql.

Do: One migration, next free prefix. Create public.brain_policy_rules (id, channel, kind, severity check in block/warn, pattern, source_url, enabled, note). RLS on. Admin SELECT via COALESCE(public.is_admin(), false). Service role all. Revoke anon and public. Grant authenticated SELECT only. No authenticated INSERT. Seed a few off-platform patterns (phone, email me, whatsapp) and prohibited-claim patterns (cure, guaranteed authentic) as enabled rows. Do not seed VeRO brand names.

Exit when: the file matches that RLS shape and has no brand-name seed; phase 3 is Done.
Do not: apply it; grant INSERT to authenticated; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Category and channel seed

```text
Do KK brain/policy-guard phase 4.

Read: the phase 3 migration; CHANNELS.md; PHASES phase 4.

Do: One migration that inserts into brain_policy_rules: liquids block on ebay and amazon and warn on site; electronics warn only; amazon and tiktok hook rows with enabled false and source_url pointing at CHANNELS.md. Do not create a second table.

Exit when: those kinds are in the file and the amazon/tiktok rows are disabled; phase 4 is Done.
Do not: apply it; call Amazon or TikTok; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Guard module

```text
Do KK brain/policy-guard phase 5.

Read: README; DECISION.md; PHASES phase 5; ebayDoNotList.ts; siteBackorderGuard.ts if phase 1 found it.

Do: Add supabase/functions/_shared/brainPolicy.ts. Load enabled rules. Check ebay_do_not_list with your own query and refuse the write if that query errors. Do not trust the fail-open helper. If siteBackorderGuard exports a function, call it. If not, read site_only_backorder. If that column is missing, refuse marketplace create and allow a site-only note. A table read error refuses. Zero rows still runs the column checks. Return blocks and warns with rule id and a propose string. Do not set a global freeze flag.

Exit when: `node scripts/brain/27-policy-guard-p5-selftest.mjs` exits 0; phase 5 is Done.
Do not: edit ebayDoNotList.ts; call eBay; edit brain-safe-act; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 - Safe-act wiring and paste mode

```text
Do KK brain/policy-guard phase 6. SOLO.

Read: README; PHASES phase 6; brain-safe-act/index.ts; brainPolicy.ts; brainLog.ts.

Do: Call the guard before every preview and confirm in brain-safe-act. A block refuses that SKU only. A warn writes policy_flags on the decision and one brain_notifications row theme policy_warning, severity action. Add admin mode policy_paste: decision status proposed, lever policy_warning, plus one bell. Do not assign acts_enabled. Paste still works when the kill switch is off.

Exit when: `node scripts/brain/27-policy-guard-p6-selftest.mjs` exits 0; a search of the new paths shows no write to acts_enabled; phase 6 is Done.
Do not: deploy; call eBay; edit brain-ebay-pulse; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 - Pulse insert filter

```text
Do KK brain/policy-guard phase 7. SOLO.

Read: README; PHASES phase 7; brain-ebay-pulse/index.ts; brainPolicy.ts.

Do: Before mode store inserts, run the guard on items that carry a SKU. Drop blocked SKUs. Keep one policy_warning bell for warnings. Do not edit brainPulseSensors.ts.

Exit when: `node scripts/brain/27-policy-guard-p7-selftest.mjs` exits 0; brainPulseSensors.ts is unchanged; phase 7 is Done.
Do not: deploy; edit brain-safe-act; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Phone paste form

```text
Do KK brain/policy-guard phase 8.

Read: README; PHASES phase 8; pages/admin/brain.html if it exists.

Do: Add js/admin/brain/policyPaste.js. One column, 16px text, one submit button, calls mode policy_paste. No hover-only control. If pages/admin/brain.html already exists, add a Policy mount and a script tag. If it does not, export renderPolicyPaste(el) and note that in the README for plan 10. Do not push.

Exit when: node --check passes; the form has no eBay URL; phase 8 is Done.
Do not: edit adminNav.js; push to main; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Ingest decision

```text
Do KK brain/policy-guard phase 9.

Read: README Phase 1 findings; docs/ebayAPI/ebayAPI_001.md compliance section; PHASES phase 9.

Do: Write INGEST.md. Quote GET /sell/compliance/v1/listing_violation_summary and GET /sell/analytics/v1/seller_standards_profile. State ebay-compliance-check will not be created. If phase 1 named a token helper, name that file. If not, say mode policy_ingest returns ingest_not_configured.

Exit when: INGEST.md names the helper or the refusal; phase 9 is Done.
Do not: call the API; add a function; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Ingest mode

```text
Do KK brain/policy-guard phase 10. SOLO.

Read: INGEST.md; PHASES phase 10; brain-ebay-pulse/index.ts.

Do: Add mode policy_ingest. If INGEST.md says there is no helper, return ingest_not_configured and write nothing. If a helper exists, call only listing_violation_summary, then write one decision and one policy_warning bell. Do not call any other eBay path. Do not invoke the mode in this chat.

Exit when: `node scripts/brain/27-policy-guard-p10-selftest.mjs` exits 0; phase 10 is Done.
Do not: invoke the mode; deploy; add ebay-compliance-check; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 11 - Apply and deploy (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/policy-guard phase 11. SOLO.

Read: README; PHASES phase 11; the two migrations; brain-safe-act/index.ts; brain-ebay-pulse/index.ts.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Apply both migrations. Deploy brain-safe-act and brain-ebay-pulse. Confirm the function count did not rise. Record unauthenticated 401s. Do not paste a warning yet.

Exit when: the table is live; both functions are deployed; 401s are in the README; phase 11 is Done.
Do not: call eBay; flip the kill switch; add a function.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Paste smoke (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/policy-guard phase 12. SOLO.

Read: PHASES phase 12; policyPaste.js; RUNBOOK if present.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Submit one short pasted warning with no buyer name. Record the bell id and the decision id in EVIDENCE.md. Read acts_enabled before and after and confirm it did not change.

Exit when: EVIDENCE.md shows one bell and an unchanged kill switch; phase 12 is Done.
Do not: call eBay; disable other act types; print a buyer name.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Official read smoke (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/policy-guard phase 13. SOLO.

Read: INGEST.md; PHASES phase 13.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Call policy_ingest once. If the result is ingest_not_configured, record that and pass. If it reads, record summary counts only. No write to eBay. No cron.

Exit when: EVIDENCE.md has the refusal or the counts; phase 13 is Done.
Do not: add a function; scrape; schedule a job.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Fail-closed fixture

```text
Do KK brain/policy-guard phase 14.

Read: brainPolicy.ts; PHASES phase 14.

Do: Add a node self-test beside the helper. A lookup error refuses. A block result does not mention flipping acts_enabled. A warn result includes a propose string. No network.

Exit when: `node scripts/brain/27-policy-guard-p14-selftest.mjs` exits 0 for that file; phase 14 is Done.
Do not: deploy; hit live eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 15 - Ops runbook

```text
Do KK brain/policy-guard phase 15.

Read: README; EVIDENCE.md; DECISION.md; INGEST.md.

Do: Write RUNBOOK.md: how to paste a warning on a phone, what block vs warn means, that the kill switch is a different control, and where the ingest result lives. Link the runbook from the README.

Exit when: RUNBOOK.md exists and is linked; phase 15 is Done.
Do not: deploy; disable every rule; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/policy-guard phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 11, 12, and 13. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase open; start plan 28's code in this chat.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 16 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
