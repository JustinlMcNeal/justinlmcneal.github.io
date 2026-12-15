# KK Brain — social and creative pod

**Goal:** After plan 17 and plan 20 are Done and trailing 30-day Orders profit clears ~$200, draft UGC-style review videos and social posts that send people to the KK site, approve every post, and publish only through the existing Instagram, Facebook, and Pinterest functions.

**Done when:** The $200 gate is met or overridden in writing; a written tool choice (Higgsfield unless a better tool is named) includes a monthly cap the owner set; Brain drafts sit in `pending` with `brain_requires_approval` until Justin approves; `process-scheduled-posts` and `auto-repost` cannot publish those rows early; one approved post is live on one platform; attention from posted rows feeds Pulse and the existing `site` SKU score; creative spend is on Higgsfield's own budget, not the Super pool; `generate-social-image` stays off.

**Status:** Not started

**Auto-chain:** off

**Gated phases:** 9, 10

**Auto-run-gated:** off

Phases 9-10 spend on creative and publish one post. Those phases are not internal-only, so Auto-run-gated stays off. Standing go does not cover spend or a public post.

Workers do not deploy, do not buy Higgsfield, and do not post. Smojo stops at phases 9 and 10 for the owner's go in that chat.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · end game [`../ENDGAME.md`](../ENDGAME.md) · pause [`../01-foundation/SOCIAL-PAUSE.md`](../01-foundation/SOCIAL-PAUSE.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · marketing [`../01-foundation/MARKETING-CONTEXT.md`](../01-foundation/MARKETING-CONTEXT.md) · [`../17-site-pod/`](../17-site-pod/) · [`../20-brain-1-0-close/`](../20-brain-1-0-close/) · [`../06-sku-score/`](../06-sku-score/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

The image pool is dry and social crons are legacy. Restarting them without a gate would spend creative budget and could publish without a click. The site is the destination. A time-boxed brand campaign is allowed only with a written start and end.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Phase 1 "read 17 and 20" and phase 6 degraded when live columns were absent. No hard stop on missing log, settings, Brain page, publishers, or the score module. | Hard-stop unless **17** and **20** are `Done` (a written waiver must name the plan), the ~$200 Orders profit gate is met or overridden in writing, and `brainLog` / `brain_settings` / `pages/admin/brain.html` / the social publishers / `brainScore.ts` exist. |
| Theme was "site-traffic attention" and `THEME_LEVERS` was locked on `brainPulseUtils.ts`. Live map is `brainLogCore.ts`. | Theme `social_attention` on `PulseItem` **and** `brainLogCore` `THEME_LEVERS` → `promo`. |
| Shared-files excluded `adminNav`, `brain-safe-act`, and `brainPulseSensors`. Execution-locks still listed those plus `amazonAuthUtils` as solo locks. | Solo locks are the files this plan edits. Do not edit `adminNav.js`, `brain-safe-act`, `brainPulseSensors.ts`, or `amazonAuthUtils.ts`. |
| Gated prompts 9-10 said "Auto runs…" and named no CLI. Close used `-Chain`. | Owner-go CLI for the approval migration and the changed-function deploys. Spend and the one public post stay owner-go. Close Done without `-Chain`. |
| A "social platform score" is not in the plan 06 check (`overall`, `ebay`, `site`, `amazon`, `tiktok`). Site with no input is already `unscored` / `site_unwired`. `HISTORY_PLATFORMS` is `overall` and `ebay` only, and it filters history, not the current upsert. | Feed attention through `channelInputs[sku].site` (`why` carries the facts). Do not invent a 0-100 from likes and do not retune `WEIGHTS`. Add `site` to `HISTORY_PLATFORMS` without removing `overall` or `ebay`. Leave `HISTORY_STATES` as `scored` and `excluded`. |
| Smojo slug was `complete plan brain/social-creative-pod`. | `"complete plan 22-social-creative-pod"`. |
| Lever boilerplate could open an experiment and invent a day count. | Draft and bell lever is `promo`. `canonicalLever("promo")` is null, so this plan does not call `windowFor` and does not add an alias. |

## Not this plan

- TikTok Shop listings (plan 23). Profile links to tiktok.com/@karrykraze stay as they are.
- eBay or Amazon listing writes.
- Turning `generate-social-image` back on (gpt-image-1 stills, Super-pool heavy).
- SMS, and any new edge function.
- Auto-posting the first wave. Every Brain post is approved.
- A new SKU-score platform, a heat-view rewrite, or `BELL_THEME_PAGES` (plan 10 owns nav).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **17** and **20** Done, unless a written waiver in this README names the plan. Plus the ~$200 Orders profit gate, or a written profit override. Silence waives neither. |
| Gate math | Combined Orders-page profit. Settled rows only: `finance_status` in (`complete`, `estimated_no_ad_fee`). If the unfiltered read returns 500 rows, sum platform slices. Higgsfield is not subtracted (FISCAL). |
| Tool | Higgsfield for product-review / UGC video, unless the owner names a better tool in phase 2. Own budget (USAGE.md). |
| Super pool | Image generation on Super stays heavy and stays off. Draft captions in this plan are templates, light, not a model call. |
| Goal | KK site traffic. A brand/follower campaign needs a written window (CHANNELS.md example is about 6 weeks). |
| Publish path | Existing `instagram-post`, `instagram-carousel`, `facebook-post`, `pinterest-post`, called by `process-scheduled-posts`. Do not add a poster. |
| Approval | `social_posts.status` already allows `pending` and `approved`, but the scheduler publishes `queued` and ignores `approved`. `auto-repost` inserts `queued` rows. Brain rows need an explicit approval column the publishers honor. |
| Legacy rows | `brain_requires_approval` defaults false so existing queued posts keep working. |
| Seatbelts | Decision log, kill switch, and caps from plans 05 and 09. A published post has no undo in this repo (no delete function found). Say so on the act. |
| Attention | Theme `social_attention`. Read `social_posts` plus tables the code already writes (`posting_time_performance`, `social_hashtag_analytics`). Do not call Instagram from Pulse. Light. Sensors do not `insertDecision`. |
| Score | Platform token `site` only, via existing `channelInputs[sku].site`. Attention facts go in `why`. No like-count formula and no `WEIGHTS` change. A SKU with no posted social row stays `unscored` / `site_unwired`. |
| Experiments | None. Lever token `promo` on the draft decision and on `THEME_LEVERS`. Do not call `windowFor`. Do not add a `canonicalLever` alias. |
| RLS | `social_posts` already has RLS, with authenticated policies `USING (true)` from `20260109_create_social_media_tables.sql`. This plan adds columns only. Tightening those policies belongs to the plan 09 security audit, not a silent change here. |
| Function cap | 101 function folders on 2026-12-05, after a 402. Zero new functions. |

## Constraints

- Phase 1 greps every function that sets `social_posts.status` to `queued` or `posted`. The guard phase edits each name on that list except `auto-queue` (phase 5 owns `auto-queue`). Confirm at least `process-scheduled-posts`, `auto-repost`, `auto-queue`, `instagram-post`, `instagram-carousel`, `facebook-post`, `pinterest-post`, `autopilot-fill`, and `instagram-insights`.
- `facebook-post` is called by the scheduler and has no `[functions.facebook-post]` block in `config.toml` (instagram-post and pinterest-post do). Do not invent a new auth scheme. Record it.
- `instagram-insights` reads and writes social tables. Pulse uses the stored rows.
- Do-not-list and marketplace policy do not block a site-traffic post about a site-legal product. Do not post adult-coin creative until the owner allows that product on the site post.
- Backorder copy must say the 4-6 week wait if the SKU is site-only backorder. Never imply eBay or Amazon availability.
- Kill switch off or unreadable: draft and queue refuse.
- Theme wiring: add `social_attention` to `PulseItem["theme"]` in `brainPulseUtils.ts` **and** `THEME_LEVERS.social_attention` = `promo` in `brainLogCore.ts`. Do not edit `js/shared/adminNav.js`.
- Score wire uses `channelInputs[sku].site`. Add `site` to `HISTORY_PLATFORMS` and keep `overall` and `ebay`. Leave `HISTORY_STATES` as `scored` and `excluded` so unwired rows stay out of history. Do not widen `brain_sku_scores_platform_check`. Do not retune `WEIGHTS`.

## Open owner questions

| Question | Default if the owner shrugs |
|---|---|
| Profit or revenue for the gate? | Combined monthly profit (ENDGAME). |
| Higgsfield or a better tool? | Higgsfield, as the foundation lean. |
| Monthly creative cap? | No spend until the owner writes a dollar cap in the gated phase. Deploy of the approval guard can still proceed. |
| How long is a brand campaign? | No campaign. Default goal stays KK site traffic. |
| Approve in batches? | No. Approve every post. |

## Shared files

Touches `supabase/functions/process-scheduled-posts/index.ts`, `auto-repost/index.ts`, `auto-queue/index.ts`, and every other queued/posted writer phase 1 names (phase 4 owns those except `auto-queue`). Adds `_shared/brainSocialSensors.ts`. Phase 8 edits `brain-ebay-pulse/index.ts` (call site only), `_shared/brainScore.ts` (`channelInputs` site path and `HISTORY_PLATFORMS`), `_shared/brainPulseUtils.ts` (`PulseItem` theme), and `_shared/brainLogCore.ts` (`THEME_LEVERS`). Phase 6 edits `pages/admin/brain.html`. One migration: `supabase/migrations/20270209_social_posts_brain_approval.sql`.

Does **not** edit `js/shared/adminNav.js`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, `ebay-manage-listing`, `ebay-manage-ads`, or `generate-social-image`. Do not run phase 8 beside plan 21 (same pulse file and `brain.html`) or beside any Active editor of `brainPulseUtils.ts` / `brainLogCore.ts`.

## Parallel chats

```text
OK after phase 1: phase 4 (publishers) with phase 5 (auto-queue) with phase 7 (sensor file)
NOT: phase 8 beside plan 21 phases that edit brain-ebay-pulse or pages/admin/brain.html
NOT: phase 8 beside an Active editor of brainPulseUtils.ts or brainLogCore.ts
NOT: phase 6 beside plan 21's edit of pages/admin/brain.html
NOT: two chats in auto-queue; solo beside anything
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/22-social-creative-pod-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. This migration adds columns only. Do not `DROP POLICY`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. Do not deploy `generate-social-image`.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Do not DELETE `brain_decisions`.
- The draft decision uses lever `promo` and `usage_class` `light`. Do not insert `brain_experiments`. Do not call `windowFor`. Do not add a `canonicalLever` alias (`canonicalLever("promo")` is null).
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- Theme `social_attention`: add to `PulseItem["theme"]` in `brainPulseUtils.ts` and `THEME_LEVERS.social_attention` → `promo` in `brainLogCore.ts`. Sensors stay compute-only (do not `insertDecision`). Do not edit `BELL_THEME_PAGES` (plan 10 owns `adminNav.js`).
- Keep pulse modes `preview`, `send`, `store`, and `score`. The social read is a call from `brain-ebay-pulse`, not a new mode and not an edit of `brainPulseSensors.ts`.
- The one live post is a real row. Synthetic rows in worker self-tests set `payload.is_test` true. Score and profit queries skip `is_test`. Do not mark the live post `is_test`.
- Site-traffic posts about a site-legal product are allowed. Do not post adult-coin creative until the owner allows that product on the site post. Never imply eBay or Amazon availability. Never auto-end a listing.
- Solo locks for this plan: the phase 4 writer files, `auto-queue`, `brainSocialSensors.ts`, `brain-ebay-pulse`, `brainScore.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `pages/admin/brain.html`, and the `20270209` migration. Do **not** edit `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270209` (`20270209_social_posts_brain_approval.sql`). Checked 2026-12-08: no file in `supabase/migrations/` starts with `20270209`, and no other plan README reserves it. Plans 20 and 21 reserve none, so leave `20270207` and `20270208` free. Do not take `20270210` (plan 23). A second file uses a letter suffix.
- Draft rows stay `pending` with `brain_requires_approval` true until Justin approves. Do not call Higgsfield or `generate-social-image` from a worker phase.
- Spend and the one public post are phases 9-10 only, after owner go, with the cap he names in that chat. No second post. Standing go does not cover them.
- Kill switch unreadable refuses the draft path.

## How to execute

1. Wait until plans **17** and **20** are `Done` (or a written waiver names the plan) and trailing 30-day Orders profit is at or above ~$200 (or overridden in writing). Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 22-social-creative-pod"`. Smojo verifies the hard depends and that plan 21 is not Active in `brain-ebay-pulse` or `pages/admin/brain.html`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/social-creative-pod phase N` (one phase per chat; parallel prep chats update `PHASES.md` via `mark-phase.ps1`).
4. **Auto-run-gated:** off. Smojo stops at gated phases 9-10 for Justin's go in that chat (standing go does not cover creative spend or a public post). After go, run the local CLI in the PROMPTS block. Never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. Close marks Done **without** `-Chain`.

## ENDGAME notes

ENDGAME's social row matches this gate and the Higgsfield lean. It does not set a monthly creative dollar cap. That cap stays an owner number. No Higgsfield client exists in the repo today (search hits are docs only).

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#22-social-creative-pod`](../INSPIRATION.md#22-social-creative-pod). Sources: [`../inspiration/`](../inspiration/).
