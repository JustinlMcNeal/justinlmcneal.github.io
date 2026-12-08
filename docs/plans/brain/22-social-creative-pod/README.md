# KK Brain — social and creative pod

**Goal:** After plan 17 and plan 20 are Done and trailing 30-day Orders profit clears ~$200, draft UGC-style review videos and social posts that send people to the KK site, approve every post, and publish only through the existing Instagram, Facebook, and Pinterest functions.

**Done when:** The $200 gate is met or overridden in writing; a written tool choice (Higgsfield unless a better tool is named) includes a monthly cap the owner set; Brain drafts sit in `pending` with `brain_requires_approval` until Justin approves; `process-scheduled-posts` and `auto-repost` cannot publish those rows early; one approved post is live on one platform; attention from posted rows feeds Pulse and the SKU score; creative spend is on Higgsfield's own budget, not the Super pool; `generate-social-image` stays off.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 9, 10
**Auto-run-gated:** off

Phases 9-10 spend on creative and publish one post. Standing go does not cover spend or a public post.

Workers do not deploy, do not buy Higgsfield, and do not post. Phases 9 and 10 are Auto with the owner's go.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · end game [`../ENDGAME.md`](../ENDGAME.md) · pause [`../01-foundation/SOCIAL-PAUSE.md`](../01-foundation/SOCIAL-PAUSE.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · marketing [`../01-foundation/MARKETING-CONTEXT.md`](../01-foundation/MARKETING-CONTEXT.md)

## Why

The image pool is dry and social crons are legacy. Restarting them without a gate would spend creative budget and could publish without a click. The site is the destination. A time-boxed brand campaign is allowed only with a written start and end.

## Not this plan

- TikTok Shop listings (plan 23). Profile links to tiktok.com/@karrykraze stay as they are.
- eBay or Amazon listing writes.
- Turning `generate-social-image` back on (gpt-image-1 stills, Super-pool heavy).
- SMS, and any new edge function.
- Auto-posting the first wave. Every Brain post is approved.

## Decisions / locked

| Topic | Decision |
|---|---|
| Gate | Combined Orders profit ~$200/mo. Depends on plans 17 and 20, plus the gate. |
| Tool | Higgsfield for product-review / UGC video, unless the owner names a better tool in phase 2. Own budget (USAGE.md). |
| Super pool | Image generation on Super stays heavy and stays off. Draft captions in this plan are templates, light, not a model call. |
| Goal | KK site traffic. A brand/follower campaign needs a written window (CHANNELS.md example is about 6 weeks). |
| Publish path | Existing `instagram-post`, `instagram-carousel`, `facebook-post`, `pinterest-post`, called by `process-scheduled-posts`. Do not add a poster. |
| Approval | `social_posts.status` already allows `pending` and `approved`, but the scheduler publishes `queued` and ignores `approved`. `auto-repost` inserts `queued` rows. Brain rows need an explicit approval column the publishers honor. |
| Legacy rows | `brain_requires_approval` defaults false so existing queued posts keep working. |
| Seatbelts | Decision log, kill switch, and caps from plans 05 and 09. A published post has no undo in this repo (no delete function found). Say so on the act. |
| Attention | Read `social_posts` plus tables the code already writes (`posting_time_performance`, `social_hashtag_analytics`). Do not call Instagram from Pulse. Light. |
| RLS | `social_posts` already has RLS, with authenticated policies `USING (true)` from `20260109_create_social_media_tables.sql`. This plan adds columns only. Tightening those policies belongs to the plan 09 security audit, not a silent change here. |
| Function cap | 101 function folders on 2026-12-05, after a 402. Zero new functions. |

## Constraints

- Phase 1 greps every function that sets `social_posts.status` to `queued` or `posted`. The guard phase edits each name on that list except `auto-queue` (phase 5 owns `auto-queue`).
- `facebook-post` is called by the scheduler and has no `[functions.facebook-post]` block in `config.toml` (instagram-post and pinterest-post do). Do not invent a new auth scheme. Record it.
- `instagram-insights` reads and writes social tables. Pulse uses the stored rows.
- Do-not-list and marketplace policy do not block a site-traffic post about a site-legal product. Do not post adult-coin creative until the owner allows that product on the site post.
- Backorder copy must say the 4-6 week wait if the SKU is site-only backorder. Never imply eBay or Amazon availability.
- Kill switch off or unreadable: draft and queue refuse.

## Open owner questions

| Question | Default if the owner shrugs |
|---|---|
| Profit or revenue for the gate? | Combined monthly profit (ENDGAME). |
| Higgsfield or a better tool? | Higgsfield, as the foundation lean. |
| Monthly creative cap? | No spend until the owner writes a dollar cap in the gated phase. Deploy of the approval guard can still proceed. |
| How long is a brand campaign? | No campaign. Default goal stays KK site traffic. |
| Approve in batches? | No. Approve every post. |

## Shared files

Touches `process-scheduled-posts`, `auto-repost`, `auto-queue`, `brain-ebay-pulse/index.ts`, the plan 06 score function, and `pages/admin/brain.html`. Adds `_shared/brainSocialSensors.ts` and one migration file. Does not edit `js/shared/adminNav.js`, `brain-safe-act`, `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK after phase 1: phase 4 (publishers) with phase 5 (auto-queue) with phase 7 (sensor file)
NOT: phase 8 beside plan 21 phases that edit brain-ebay-pulse
NOT: phase 6 beside plan 21's edit of pages/admin/brain.html
NOT: two chats in auto-queue; solo beside anything
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/22-social-creative-pod-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270209`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Draft rows stay `pending` with `brain_requires_approval` true until Justin approves. Do not call Higgsfield or `generate-social-image` from a worker phase.
- Spend and the one public post are phase 9-10 only, after owner go, with the cap he names in that chat. No second post.
- Kill switch unreadable refuses the draft path. Reserved migration prefix `20270208`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/social-creative-pod`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## ENDGAME notes

ENDGAME's social row matches this gate and the Higgsfield lean. It does not set a monthly creative dollar cap. That cap stays an owner number. No Higgsfield client exists in the repo today (search hits are docs only).

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#22-social-creative-pod`](../INSPIRATION.md#22-social-creative-pod). Sources: [`../inspiration/`](../inspiration/).
