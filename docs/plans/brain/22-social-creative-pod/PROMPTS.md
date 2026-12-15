# Social and creative pod — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/social-creative-pod phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block, after Justin's go in that chat. Standing go does not cover phases 9-10. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/22-social-creative-pod-pN-selftest.mjs`.

---

## Phase 1 - Gate check + findings

```text
Do KK brain/social-creative-pod phase 1. SOLO.

Read: this README + PHASES phase 1; plans 17 and 20 README status lines; PROFIT-SOT.md; FISCAL.md; SOCIAL-PAUSE.md; supabase/migrations/20260720_social_posts_status_alignment.sql; 20260109_create_social_media_tables.sql (RLS); 20261219_brain_sku_scores.sql (platform check); brainScore.ts HISTORY_PLATFORMS; brainPulseUtils.ts theme union; brainLogCore.ts THEME_LEVERS; process-scheduled-posts, auto-queue, auto-repost, autopilot-fill, generate-social-image (header), instagram-post, instagram-carousel, instagram-insights, facebook-post, pinterest-post; config.toml blocks for instagram-post, pinterest-post, and facebook-post. Confirm `_shared/brainLog.ts`, brain_settings, and pages/admin/brain.html exist.

Do: If plan 17 or plan 20 Status does not start with Done and this README has no written waiver naming that plan, stop and leave Not started. If brainLog, brain_settings, brain.html, process-scheduled-posts, auto-repost, auto-queue, or brainScore.ts is missing, stop and leave Not started. Do not create those files. Compute trailing 30-day combined Orders profit the Orders-page way, settled finance_status complete and estimated_no_ad_fee only (if the unfiltered read hits 500 rows, sum platform slices). Grep functions for social_posts status writes to queued or posted and list them. Record that no Higgsfield client exists, generate-social-image is gpt-image-1 stills, and facebook-post has no config.toml block. Record that prefix 20270209 is unused and that the score check already allows site and does not allow social. Promote indexes to Active only when the dollar gate is at or above ~$200, or the owner overrode that dollar figure in writing. Otherwise leave Not started.

Exit when: findings are in the README; phase 1 is Done only if 17 and 20 passed (or were waived by name) and the profit gate passed or the owner overrode it in writing (indexes Active). If the gate failed, leave phase 1 Not started.
Do not: call a social API; generate an image; deploy; spend; mark phase 1 Done on a failed gate; promote if depends are missing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** off. Confirm reserved migration prefix 20270209 is unused before writing SQL.
```

## Phase 2 - Creative tool decision

```text
Do KK brain/social-creative-pod phase 2.

Read: README findings + SOCIAL-PAUSE.md + USAGE.md + PHASES phase 2.

Do: Write TOOL-DECISION.md. Default tool is Higgsfield for a UGC-style product-review video. Super-pool generate-social-image stays off (heavy). Higgsfield is its own budget. Leave the monthly dollar cap blank. Default campaign goal is KK site traffic. A brand window needs owner-written start and end dates. Template captions only, so draft work is light.

Exit when: TOOL-DECISION.md exists with the cap blank; phase 2 Done.
Do not: create an account; spend; call Higgsfield or an image model.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Approval columns migration

```text
Do KK brain/social-creative-pod phase 3.

Read: README + PHASES phase 3; supabase/migrations/20261117_brain_act_log.sql for the style of a file that is not applied; 20260109_create_social_media_tables.sql RLS section.

Do: Add supabase/migrations/20270209_social_posts_brain_approval.sql. Alter social_posts with brain_requires_approval boolean not null default false, approved_by uuid, approved_at timestamptz, and video_brief text. Use add column if not exists. Do not drop or replace policies. Comment that apply is phase 9.

Exit when: the file exists and contains no DROP POLICY and no ENABLE that changes access; phase 3 Done.
Do not: apply it; change the status check list; use prefix 20270207, 20270208, or 20270210.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Publisher approval guard

```text
Do KK brain/social-creative-pod phase 4.

Read: README writer list + PHASES phase 4; process-scheduled-posts/index.ts; auto-repost/index.ts; any other writer phase 1 named except auto-queue.

Do: Those functions must not move a brain_requires_approval row to processing, queued, or posted when approved_by is null. Legacy rows (flag false) stay on the current path. Do not edit auto-queue in this phase. Prove the new branch with a source-scan self-test that reads each function source, checks the guard, and rejects a `node:` import. Do not import those edge files. Leave their existing Deno imports in place. Do not add a `node:` import.

Exit when: each named file has the check and `node scripts/brain/22-social-creative-pod-p4-selftest.mjs` exits 0; phase 4 Done.
Do not: deploy; post; edit auto-queue.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Draft-only auto-queue path

```text
Do KK brain/social-creative-pod phase 5.

Read: README + TOOL-DECISION.md + PHASES phase 5; auto-queue/index.ts; _shared/brainLog.ts; plan 09 settings names from the 09 README.

Do: Add a draft mode that inserts one social_posts row: status pending, brain_requires_approval true, platform one of instagram, facebook, or pinterest, template caption, link to the KK product page, video_brief for a spoken review and a site CTA. Read the kill switch and the social act flag; refuse if off or unreadable. Write one proposed decision with lever promo and usage_class light. Do not insert brain_experiments. Do not call windowFor. Do not add a canonicalLever alias. Block any path in this file that would set queued while the flag is true and approved_by is null. No call to generate-social-image, Higgsfield, or a social network. Prove the new branch with a source-scan self-test that reads auto-queue source, checks the draft path and the guard, and rejects a `node:` import. Do not import the edge file. Leave its existing Deno imports in place. Do not add a `node:` import.

Exit when: `node scripts/brain/22-social-creative-pod-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: edit the scheduler; spend; post; add a function directory.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Approval UI

```text
Do KK brain/social-creative-pod phase 6.

Read: README + PHASES phase 6; pages/admin/brain.html.

Do: A Social tab lists Brain drafts (brain_requires_approval true, status pending). Approve writes approved_by and approved_at for one row. A second control, Queue, sets status queued only after that. Show that a live post cannot be undone here. Escape text. The controls stay in the page when the approval columns are not applied yet (apply is phase 9). If a read fails because those columns are absent, show a short note and keep the controls.

Exit when: the controls are in brain.html; the inline script is extracted and `node --check` exits 0 on that extract (do not run node on the html file); phase 6 Done.
Do not: edit js/shared/adminNav.js or pages/admin/social.html; post; commit; skip the controls because the migration is unapplied.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Attention sensors

```text
Do KK brain/social-creative-pod phase 7.

Read: README findings (which analytics tables exist) + PHASES phase 7; instagram-insights/index.ts for table names only.

Do: Add _shared/brainSocialSensors.ts. Export a pure function over rows the caller passes (posted social_posts and the analytics tables phase 1 confirmed). Do not import a Supabase client or fetch in this file. Emit social_attention items (product, platform, what moved), proposeOnly. If a table is absent, emit source missing. Do not insertDecision. Usage class light. The module has zero Deno imports, zero URL imports, and zero node: imports, so the self-test may import it.

Exit when: `node scripts/brain/22-social-creative-pod-p7-selftest.mjs` exits 0; phase 7 Done.
Do not: edit brain-ebay-pulse, brainPulseUtils.ts, or brainLogCore.ts; call Instagram.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Wire sensors and scores

```text
Do KK brain/social-creative-pod phase 8. SOLO.

Read: README + PHASES phase 8; brain-ebay-pulse/index.ts; brainPulseUtils.ts; brainLogCore.ts THEME_LEVERS; _shared/brainScore.ts HISTORY_PLATFORMS; SKU-SCORE.md; 20261219_brain_sku_scores.sql platform check.

Do: Add social_attention to the PulseItem theme union. Set THEME_LEVERS.social_attention to promo in brainLogCore.ts. Import brainSocialSensors into the pulse run and pass it rows the pulse already loaded. Do not add a pulse mode and do not edit brainPulseSensors.ts. Pass attention as channelInputs[sku].site. Put the attention facts in why. Do not invent a 0-100 from a like count and do not retune WEIGHTS. A SKU with no posted social row stays unscored / site_unwired. Add site to HISTORY_PLATFORMS and keep overall and ebay. Leave HISTORY_STATES as scored and excluded. Do not add a platform value. Do not change ebay, amazon, or tiktok scores from social rows. Do not call windowFor. Skip this edit if plan 21 is mid-edit on brain-ebay-pulse or pages/admin/brain.html; wait and say so. Prove the edited files with a source-scan self-test. Do not import an edge file that uses Deno.

Exit when: `node scripts/brain/22-social-creative-pod-p8-selftest.mjs` exits 0; PulseItem and THEME_LEVERS both contain social_attention; phase 8 Done.
Do not: deploy; call a social API; edit adminNav.js; widen the platform check.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Deploy and creative spend

```text
Do KK brain/social-creative-pod phase 9. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover creative spend or a deploy that enables publishing.

Read: README + PHASES phase 9; TOOL-DECISION.md; supabase/migrations/20270209_social_posts_brain_approval.sql; the functions phases 4, 5, and 8 changed.

Do:
1. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270209_social_posts_brain_approval.sql` (never `supabase db push`).
2. Deploy each function phase 4 or phase 5 changed, plus `brain-ebay-pulse`: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (never `functions download` in the repo root). Do not deploy `generate-social-image`. Do not add a function directory.
3. Spend only if Justin wrote a monthly dollar cap in this chat and one Higgsfield (or the tool named in TOOL-DECISION.md) render fits that cap. That spend is the tool's own budget, not the Super pool. Attach the file through the existing social asset path. If the cap is blank, spend $0. Record the receipt or the explicit zero in the README. Do not queue or post.
Do not: enable generate-social-image; print secrets; invoke Pulse; schedule a cron.

Exit when: the approval columns are on social_posts; the named functions are deployed; the README shows a receipt inside the cap or an explicit zero; phase 9 Done.
On hard failure: `mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 9 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 10 - One-post smoke

```text
Do KK brain/social-creative-pod phase 10. SOLO.
**Auto-run-gated:** off — wait for Justin's explicit go (standing go does NOT cover a public post).

Read: README + PHASES phase 10; the Social tab on pages/admin/brain.html.

Do: Justin approves one draft (approved_by and approved_at) and queues that one row. Confirm one platform shows the post and the link points at the KK site. Write EVIDENCE.md with the social_posts id, the decision id, and the live URL. Record that this repo has no social delete or undo. The live row is not is_test. Do not post a second item.
Do not: call an unofficial delete API; invoke Pulse; schedule a cron; print secrets.

Exit when: EVIDENCE.md shows one posted row and one live URL; phase 10 Done.
On hard failure: `mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 10 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 - Runbook

```text
Do KK brain/social-creative-pod phase 11.

Read: README + EVIDENCE.md + TOOL-DECISION.md + PHASES phase 11.

Do: Write RUNBOOK.md. Drafts are light. Renders are the creative budget. Approval is one post at a time. Kill switch stops drafts and queues. Re-pause means leave generate-social-image off and stop the render tool. Link RUNBOOK.md from the README.

Exit when: RUNBOOK.md is linked from the README; phase 11 Done.
Do not: change live crons or spend.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Indexes + plan close (solo)

```text
Do KK brain/social-creative-pod phase 12. SOLO.

Read: README + PHASES + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-11 are Done. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README; Done (date) on docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Leave Auto-run-gated off.

Exit when: those four say Done (date); phase 12 Done.
Do not: mark Done with phase 10 open; start another plan's code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 12 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
