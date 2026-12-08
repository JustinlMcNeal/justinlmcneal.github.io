# Social and creative pod — phases

**One phase per job.** Auto-chain off until promoted. Gated phases 9 and 10 are Auto with owner go. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / research / locks (docs) |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Gate check + findings | Not started | - | solo | Read plans 17 and 20, Orders profit with the 500-row rule, SOCIAL-PAUSE, and every function that writes social_posts status queued or posted. Record Higgsfield absence, generate-social-image as stills, facebook-post config gap, and the authenticated-true RLS policies On promote set Auto-chain on and leave Auto-run-gated unchanged. | README states profit and the writer list; phase 1 Done only when plans 17 and 20 are Done and profit is at or above $200, or the owner overrode in writing, and the indexes are then Active; on a fail leave this row Not started | Call Instagram, Facebook, Pinterest, or Higgsfield; deploy; generate an image |
| 2 | Creative tool decision | Not started | 1 | P | Write TOOL-DECISION.md: Higgsfield default, own budget, Super image gen remains off, site-traffic goal, campaign only with written dates, monthly cap left blank for the owner | TOOL-DECISION.md exists and leaves the dollar cap blank; phase 2 Done | Open an account; spend; call a model |
| 3 | Approval columns migration | Not started | 1 | D | Write one migration adding social_posts.brain_requires_approval boolean not null default false, approved_by uuid null, approved_at timestamptz null, video_brief text null. Do not replace RLS policies | Migration file exists, is not applied, and does not DROP POLICY; phase 3 Done | Apply it; change status check values |
| 4 | Publisher approval guard | Not started | 3 | F | Pure module or source-scan self-test (no Deno, no node: import). In each queued or posted writer from phase 1 except auto-queue, skip or refuse a brain_requires_approval row whose approved_by is null. process-scheduled-posts and auto-repost are on that list unless phase 1 proved otherwise | Those files check the flag; node scripts/brain/22-social-creative-pod-p4-selftest.mjs exits 0; phase 4 Done | Edit auto-queue; deploy; publish |
| 5 | Draft-only auto-queue path | Not started | 2,3 | F | Pure module or source-scan self-test (no Deno, no node: import). In auto-queue only, add a draft path that inserts status pending, brain_requires_approval true, a template caption, a KK site link, and video_brief for a review video. Refuse when the kill switch is off or unreadable. Write a decision row. Do not call generate-social-image or Higgsfield. Also refuse to set queued on an unapproved Brain row | auto-queue contains the draft path and the guard; node scripts/brain/22-social-creative-pod-p5-selftest.mjs exits 0; phase 5 Done | Edit process-scheduled-posts; spend; post |
| 6 | Approval UI | Not started | 4,5 | U | On pages/admin/brain.html, list pending Brain posts, Approve (sets approved_by and approved_at), then Queue (sets queued). One post at a time. Show the no-undo note | The page has Approve and Queue; a syntax check passes; phase 6 Done | Edit adminNav.js or social.html; post; commit |
| 7 | Attention sensors | Not started | 1 | F | Pure module or source-scan self-test (no Deno, no node: import). Add _shared/brainSocialSensors.ts reading posted social_posts and the analytics tables phase 1 confirmed. Theme is site-traffic attention. Missing source is an explicit item. Light. No network | File exists; node scripts/brain/22-social-creative-pod-p7-selftest.mjs exits 0; phase 7 Done | Edit brain-ebay-pulse; call Instagram |
| 8 | Wire sensors and scores | Not started | 7 | solo | Call the sensors from brain-ebay-pulse. Extend the plan 06 score function with a social platform score from those attention inputs. Do not score a marketplace from a like count | Both call sites exist; type check passes; phase 8 Done | Deploy; call a social API; edit this file while plan 21 is in brain-ebay-pulse |
| 9 | Deploy and creative spend | Not started | 2,4,5,6,8 | solo | GATED, Auto, owner go. Apply the migration, deploy the changed functions, and spend on one Higgsfield (or named tool) render only if the owner wrote a cap and this render fits it. Attach the file to the existing social asset path. If the cap is blank, deploy and do not spend | Migration applied; functions deployed; spend is either a receipt inside the cap or an explicit zero; phase 9 Done | Post the row; turn on generate-social-image; add a function |
| 10 | One-post smoke | Not started | 9 | solo | GATED, Auto, owner go. Justin approves one draft and queues it. Verify one platform shows the post and the site link. Record decision id. State there is no undo | EVIDENCE.md shows one posted row and one live URL; phase 10 Done | Post a second item; delete via an unofficial API |
| 11 | Runbook | Not started | 10 | X | Write RUNBOOK.md: light drafts, heavy or separate-budget render, approval, kill switch, how to re-pause generation | RUNBOOK.md linked from the README; phase 11 Done | Change live crons |
| 12 | Indexes + plan close (solo) | Not started | 11 | solo | Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row after phases 1-11 are Done. Set Auto-chain off. Leave Auto-run-gated unchanged.| Four statuses Done (date); phase 12 Done | Mark Done with phase 10 open |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 4 publishers | Phase 5 auto-queue | Phase 7 sensors |

**Solo:** 1, 8, 9, 10, 12. Phase 8 is the only phase that edits `brain-ebay-pulse`.
