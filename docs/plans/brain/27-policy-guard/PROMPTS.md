# KK Brain policy guard — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/policy-guard phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block, after owner go. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/27-policy-guard-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/policy-guard phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 27; plans 05, 09, and 10 status lines; ARCHITECTURE.md (policy_warning); DO-NOT-LIST.md; CHANNELS.md; supabase/functions/_shared/ebayDoNotList.ts; docs/ebayAPI/ebayAPI_001.md (listing_violation_summary and seller_standards_profile); supabase/functions/brain-safe-act/index.ts auth; pages/admin/brain.html. Confirm brainLog.ts and brain_settings exist. Confirm there is no supabase/functions/ebay-compliance-check.

Do: If plan 05, 09, or 10 Status does not start with Done, or brainLog.ts, brain_settings, or pages/admin/brain.html is missing, stop and leave this plan Not started. Do not create those files. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Set Auto-chain on and leave Auto-run-gated off. Under "Phase 1 findings" record: loadEbayDoNotListProductIds returns an empty set on error and isEbayDoNotListProductCode returns false on error; brain-safe-act is admin JWT and does not accept x-cron-secret; the function entry count; that no supabase/migrations/20270214* file exists. Write exactly one line, TOKEN_HELPER: <path of an existing token helper> or NO_TOKEN_HELPER. Do not look for siteBackorderGuard.ts.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: call eBay; add a function; edit the fail-open helper; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Guard decision memo

```text
Do KK brain/policy-guard phase 2.

Read: README locks; PHASES phase 2; ARCHITECTURE.md event row for policy_warning.

Do: Write DECISION.md. State block vs warn, no blanket freeze, fail closed on lookup error, paste before any official call, the phase 1 token line is the only ingest branch, no new function, usage class light, and that acts_enabled is never flipped here. State that canonicalLever("policy") is null and this plan does not call windowFor.

Exit when: DECISION.md matches the README; phase 2 is Done.
Do not: hard-code patterns in TypeScript; deploy; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Rules table

```text
Do KK brain/policy-guard phase 3.

Read: README; PHASES phase 3; supabase/migrations/20261117_brain_act_log.sql.

Do: Write supabase/migrations/20270214_brain_policy_rules.sql. Create public.brain_policy_rules (id, channel, kind, severity check in block/warn, pattern, source_url, enabled, note). RLS on. Admin SELECT via COALESCE(public.is_admin(), false). Service role all. Revoke anon and public. Grant authenticated SELECT only. No authenticated INSERT. Seed a few off-platform patterns (phone, email me, whatsapp) and prohibited-claim patterns (cure, guaranteed authentic) as enabled rows. Do not seed VeRO brand names.

Exit when: the file matches that RLS shape and has no brand-name seed; phase 3 is Done.
Do not: apply it; grant INSERT to authenticated; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Category and channel seed

```text
Do KK brain/policy-guard phase 4.

Read: the phase 3 migration; CHANNELS.md; PHASES phase 4.

Do: Write supabase/migrations/20270214b_brain_policy_category_seed.sql. Insert into brain_policy_rules: liquids block on ebay and amazon and warn on site; electronics warn only; amazon and tiktok hook rows with enabled false and source_url pointing at CHANNELS.md. Do not create a second table.

Exit when: those kinds are in the file and the amazon/tiktok rows are disabled; phase 4 is Done.
Do not: apply it; call Amazon or TikTok; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Guard module

```text
Do KK brain/policy-guard phase 5.

Read: README; DECISION.md; PHASES phase 5; ebayDoNotList.ts (read only, to avoid its fail-open return).

Do: Add supabase/functions/_shared/brainPolicy.ts. Load enabled rules. Select ebay_do_not_list yourself. Error, missing row, null, or true refuses the write. Only exact false passes. Do not import ebayDoNotList.ts or siteBackorderGuard.ts. A table read error refuses. Zero rule rows still run the column check. Return blocks and warns with rule id and a propose string. Do not set a global freeze flag. Export checkBrainPolicy({ sb, channel, productId, text? }) returning { allowed, blocks, warns, refusal }. Plans 28, 29, and 30 call this one name.

Exit when: `node scripts/brain/27-policy-guard-p5-selftest.mjs` exits 0; phase 5 is Done.
Do not: edit ebayDoNotList.ts; call eBay; edit brain-safe-act; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 - Safe-act wiring and paste mode

```text
Do KK brain/policy-guard phase 6. SOLO.

Read: README; PHASES phase 6; brain-safe-act/index.ts; brainPolicy.ts; brainLog.ts; brainPulseUtils.ts PulseItem theme union; brainLogCore.ts THEME_LEVERS.

Do: Call the guard before every preview and confirm in brain-safe-act. A block refuses that SKU only. A warn writes policy_flags on the decision and one brain_notifications row theme policy_warning, severity action, with decision_id and an idempotent dedupe_key. Add admin mode policy_paste: decision status proposed, lever policy, plus one bell. Do not accept x-cron-secret. Do not assign acts_enabled. Add policy_warning to PulseItem["theme"] in brainPulseUtils.ts and THEME_LEVERS.policy_warning = "policy" in brainLogCore.ts. Do not edit LEVER_ALIASES. Do not call windowFor. Do not edit adminNav.js. Exempt: ebay_qty_lower and ebay_qty_undo (lower-only, protective). A lookup error or a block never refuses those two; the guard may only add a warn. Create, relist, price, ads, bundle, listing, image, and qty-raise acts get the full guard. The guard ignores away_mode.

Exit when: `node scripts/brain/27-policy-guard-p6-selftest.mjs` exits 0; a search of the new paths shows no write to acts_enabled; phase 6 is Done.
Do not: deploy; call eBay; edit brain-ebay-pulse; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

The self-test reads the safe-act source. It does not import the edge file.
```

## Phase 7 - Pulse insert filter

```text
Do KK brain/policy-guard phase 7. SOLO.

Read: README; PHASES phase 7; brain-ebay-pulse/index.ts; brainPolicy.ts.

Do: Before mode store inserts, run the guard on items that carry a SKU. Drop blocked SKUs. Keep one policy_warning bell for warnings, with decision_id and dedupe_key. Do not edit brainPulseSensors.ts. Do not add policy_ingest in this phase.

Exit when: `node scripts/brain/27-policy-guard-p7-selftest.mjs` exits 0; brainPulseSensors.ts is unchanged; phase 7 is Done.
Do not: deploy; edit brain-safe-act; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

The self-test reads the pulse source. It does not import the edge file.
```

## Phase 8 - Phone paste form

```text
Do KK brain/policy-guard phase 8.

Read: README; PHASES phase 8; pages/admin/brain.html.

Do: Add js/admin/brain/policyPaste.js. One column, 16px text, one submit button, calls mode policy_paste. No hover-only control. Add a Policy mount and a script tag on pages/admin/brain.html. Do not push.

Exit when: node --check passes on policyPaste.js; brain.html contains the Policy mount; the form has no eBay URL; phase 8 is Done.
Do not: edit adminNav.js; push to main; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Ingest decision

```text
Do KK brain/policy-guard phase 9.

Read: README Phase 1 findings; docs/ebayAPI/ebayAPI_001.md compliance section; PHASES phase 9.

Do: Write INGEST.md. Quote GET /sell/compliance/v1/listing_violation_summary and GET /sell/analytics/v1/seller_standards_profile. State ebay-compliance-check will not be created. Copy the phase 1 line TOKEN_HELPER: <path> or NO_TOKEN_HELPER. Do not add a third branch.

Exit when: INGEST.md copies that one line; phase 9 is Done.
Do not: call the API; add a function; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Ingest mode

```text
Do KK brain/policy-guard phase 10. SOLO.

Read: INGEST.md; PHASES phase 10; brain-ebay-pulse/index.ts mode union (preview, send, store, score, evaluate, heartbeat, chat, support, restock).

Do: Add mode policy_ingest to the mode union and return before runAllSensors. If INGEST.md says NO_TOKEN_HELPER, return ingest_not_configured and write nothing. If it says TOKEN_HELPER, call only listing_violation_summary and seller_standards_profile, then write one decision (lever policy, status proposed, usage_class light) and one policy_warning bell. Do not call any eBay write path. Keep every existing mode. Do not invoke the mode in this chat.

Exit when: `node scripts/brain/27-policy-guard-p10-selftest.mjs` exits 0; phase 10 is Done.
Do not: invoke the mode; deploy; add ebay-compliance-check; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

The self-test reads the pulse source. It does not import the edge file.
```

## Phase 11 - Apply and deploy (GATED)

```text
Do KK brain/policy-guard phase 11. SOLO.
Auto-run-gated: off — wait for Justin's go in this chat before any command. Standing go does not cover this phase.

Read: README; PHASES phase 11; the two migrations; brain-safe-act/index.ts; brain-ebay-pulse/index.ts.

Do:
1. Confirm supabase/config.toml gained no new function block and no new folder under supabase/functions/.
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270214_brain_policy_rules.sql
3. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270214b_brain_policy_category_seed.sql
4. node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_policy_rules
   Require the output to contain RLS_AUDIT_PASSED.
5. supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
6. supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
7. node scripts/supabase/invoke-brain-pulse.mjs --fn brain-safe-act --unauth-check
8. node scripts/supabase/invoke-brain-pulse.mjs --fn brain-ebay-pulse --unauth-check
Record both 401 lines in the README. Do not paste a warning. Do not invoke policy_ingest.

Exit when: the table is live; both functions are deployed; both 401s are recorded; phase 11 is Done.
Do not: call eBay; flip acts_enabled; add a function; supabase db push; functions download; push to main.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 - Paste smoke (GATED)

```text
Do KK brain/policy-guard phase 12. SOLO.
Auto-run-gated: off — wait for Justin's go in this chat before any command. The paste is an admin session on the phone form. Do not send x-cron-secret to brain-safe-act.

Read: PHASES phase 12; js/admin/brain/policyPaste.js.

Do:
1. node scripts/supabase/brain-exec-sql.mjs --query "select acts_enabled from public.brain_settings where id = 1"
2. Justin submits one short pasted warning with no buyer name from the Policy form on the phone. The row is payload.is_test true and the dedupe_key starts with test:.
3. Repeat the acts_enabled query. It must match step 1.
4. node scripts/supabase/brain-exec-sql.mjs --query "select id, decision_id, dedupe_key, theme from public.brain_notifications where theme = 'policy_warning' order by id desc limit 1"
Write the bell id, the decision id, and both acts_enabled values in EVIDENCE.md. Do not print the pasted text.

Exit when: EVIDENCE.md shows one bell and an unchanged kill switch; phase 12 is Done.
Do not: call eBay; invoke-brain-pulse.mjs against brain-safe-act; disable other act types.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Official read smoke (GATED)

```text
Do KK brain/policy-guard phase 13. SOLO.
Auto-run-gated: off — wait for Justin's explicit go. Standing go does not cover an eBay read.

Read: INGEST.md; README Phase 1 findings; PHASES phase 13.

Do: Follow the one line from phase 1.
- NO_TOKEN_HELPER: do not invoke. Write NO_TOKEN_HELPER in EVIDENCE.md.
- TOKEN_HELPER: run `node scripts/supabase/invoke-brain-pulse.mjs --mode policy_ingest` once. Write summary counts only in EVIDENCE.md. No listing body. No buyer data.
No cron. No eBay write endpoint.

Exit when: EVIDENCE.md has NO_TOKEN_HELPER or the counts; phase 13 is Done.
Do not: add a function; scrape; schedule a job; call a write path.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 - Fail-closed fixture

```text
Do KK brain/policy-guard phase 14.

Read: brainPolicy.ts; PHASES phase 14.

Do: The node self-test shows a lookup error refuses, a block result does not assign acts_enabled, a warn result includes a propose string, and the source does not import ebayDoNotList.ts. No network.

Exit when: `node scripts/brain/27-policy-guard-p14-selftest.mjs` exits 0; phase 14 is Done.
Do not: deploy; hit live eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 15 - Ops runbook

```text
Do KK brain/policy-guard phase 15.

Read: README; EVIDENCE.md; DECISION.md; INGEST.md.

Do: Write RUNBOOK.md: how to paste a warning on a phone, what block vs warn means, that the kill switch is a different control, and where the ingest result lives. Link the runbook from the README. Also add a read-only query to the runbook: top policy rules by hits in the last 30 days (from policy_flags on decisions), so Justin can disable a noisy rule.

Exit when: RUNBOOK.md exists and is linked; phase 15 is Done.
Do not: deploy; disable every rule; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/policy-guard phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 11, 12, and 13. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase open; start plan 28's code; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/27-policy-guard -Phase 16 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
