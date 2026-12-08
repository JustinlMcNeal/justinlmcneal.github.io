# Social and creative pod — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/social-creative-pod phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/22-social-creative-pod-pN-selftest.mjs`.

---

## Phase 1 - Gate check + findings

```text
Do KK brain/social-creative-pod phase 1. SOLO.

Read: this README + PHASES phase 1; plans 17 and 20 READMEs; PROFIT-SOT.md; FISCAL.md; SOCIAL-PAUSE.md; supabase/migrations/20260720_social_posts_status_alignment.sql; process-scheduled-posts, auto-queue, auto-repost, generate-social-image (header), facebook-post, and config.toml blocks for instagram-post, pinterest-post, and facebook-post.

Do: Compute trailing 30-day combined Orders profit the Orders-page way (if the unfiltered read hits 500 rows, sum platform slices). Grep functions for social_posts status writes to queued or posted and list them. Record that no Higgsfield client exists, generate-social-image is gpt-image-1 stills, and facebook-post has no config.toml block. Promote indexes to Active only when plans 17 and 20 are Done and profit is at or above $200, or the owner overrode in writing. Otherwise leave Not started.

Exit when: findings are in the README; phase 1 is Done only if the gate passed or the owner overrode in writing (indexes Active). If the gate failed, leave phase 1 Not started.
Do not: call a social API; generate an image; deploy; spend; mark phase 1 Done on a failed gate.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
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

Do: Add one migration file that alters social_posts with brain_requires_approval boolean not null default false, approved_by uuid, approved_at timestamptz, and video_brief text. Use add column if not exists. Do not drop or replace policies. Comment that apply is phase 9.

Exit when: the file exists and contains no DROP POLICY and no ENABLE that changes access; phase 3 Done.
Do not: apply it; change the status check list.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Publisher approval guard

```text
Do KK brain/social-creative-pod phase 4.

Read: README writer list + PHASES phase 4; process-scheduled-posts/index.ts; auto-repost/index.ts; any other writer phase 1 named except auto-queue.

Do: Those functions must not move a brain_requires_approval row to processing, queued, or posted when approved_by is null. Legacy rows (flag false) stay on the current path. Do not edit auto-queue in this phase.

Exit when: each named file has the check and `node scripts/brain/22-social-creative-pod-p4-selftest.mjs` exits 0; phase 4 Done.
Do not: deploy; post; edit auto-queue.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 5 - Draft-only auto-queue path

```text
Do KK brain/social-creative-pod phase 5.

Read: README + TOOL-DECISION.md + PHASES phase 5; auto-queue/index.ts; _shared/brainLog.ts; plan 09 settings names from the 09 README.

Do: Add a draft mode that inserts one social_posts row: status pending, brain_requires_approval true, platform one of instagram, facebook, or pinterest, template caption, link to the KK product page, video_brief for a spoken review and a site CTA. Read the kill switch and the social act flag; refuse if off or unreadable. Write a proposed decision. Block any path in this file that would set queued while the flag is true and approved_by is null. No call to generate-social-image, Higgsfield, or a social network.

Exit when: `node scripts/brain/22-social-creative-pod-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: edit the scheduler; spend; post; add a function directory.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 - Approval UI

```text
Do KK brain/social-creative-pod phase 6.

Read: README + PHASES phase 6; pages/admin/brain.html.

Do: A Social tab lists Brain drafts (brain_requires_approval true, status pending). Approve writes approved_by and approved_at for one row. A second control, Queue, sets status queued only after that. Show that a live post cannot be undone here. Escape text. Degrade to a short note if the columns are not on the live database yet.

Exit when: the controls are in brain.html and the page script passes a syntax check; phase 6 Done.
Do not: edit js/shared/adminNav.js or pages/admin/social.html; post; commit.

Then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Attention sensors

```text
Do KK brain/social-creative-pod phase 7.

Read: README findings (which analytics tables exist) + PHASES phase 7; instagram-insights/index.ts for table names only.

Do: Add _shared/brainSocialSensors.ts. Read posted social_posts and the analytics tables phase 1 confirmed. Emit site-traffic attention items (product, platform, what moved). If a table is absent, emit source missing. Usage class light. No fetch.

Exit when: `node scripts/brain/22-social-creative-pod-p7-selftest.mjs` exits 0; phase 7 Done.
Do not: edit brain-ebay-pulse; call Instagram.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Wire sensors and scores

```text
Do KK brain/social-creative-pod phase 8. SOLO.

Read: README + PHASES phase 8; brain-ebay-pulse/index.ts; the score function path in 06-sku-score/README.md; SKU-SCORE.md.

Do: Import brainSocialSensors into the pulse run. Add a social platform score in the 06 function from attention inputs (not a marketplace profit score). Skip this edit if plan 21 is mid-edit on brain-ebay-pulse; wait and say so. No new function.

Exit when: both files reference the social inputs and a type check passes; phase 8 Done.
Do not: deploy; call a social API.

Then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Deploy and creative spend

```text
Do KK brain/social-creative-pod phase 9. SOLO.

Gated. Auto runs this with the owner's go. Workers do not run this block. Apply the approval-column migration. Deploy the changed functions (no new function directory). If the owner has written a monthly creative cap, render one UGC review video inside that cap on the chosen tool and attach it through the existing social asset path. If the cap is still blank, deploy and spend nothing. Do not queue or post. Do not enable generate-social-image. Record the receipt or the zero in the README.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - One-post smoke

```text
Do KK brain/social-creative-pod phase 10. SOLO.

Gated. Auto runs this with the owner's go. Workers do not run this block. Justin approves one draft and queues it. Confirm one platform shows the post and the link points at the KK site. Write EVIDENCE.md with the social_posts id and the decision id. Record that this repo has no social delete or undo. Do not post a second item.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Runbook

```text
Do KK brain/social-creative-pod phase 11.

Read: README + EVIDENCE.md + TOOL-DECISION.md + PHASES phase 11.

Do: Write RUNBOOK.md. Drafts are light. Renders are the creative budget. Approval is one post at a time. Kill switch stops drafts and queues. Re-pause means leave generate-social-image off and stop the render tool.

Exit when: RUNBOOK.md is linked from the README; phase 11 Done.
Do not: change live crons or spend.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Indexes + plan close (solo)

```text
Do KK brain/social-creative-pod phase 12. SOLO.

Read: README + PHASES + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-11 are Done. Set Status Done (date) on this README, both indexes, and the roadmap row.

Exit when: those four say Done (date); phase 12 Done.
Do not: mark Done with phase 10 open; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/22-social-creative-pod -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
