# KK Brain — social and creative pod

**Goal:** After plan 17 and plan 20 are Done and trailing 30-day Orders profit clears ~$200, draft UGC-style review videos and social posts that send people to the KK site, approve every post, and publish only through the existing Instagram, Facebook, and Pinterest functions.

**Done when:** The $200 gate is met or overridden in writing; a written tool choice (Higgsfield unless a better tool is named) includes a monthly cap the owner set; Brain drafts sit in `pending` with `brain_requires_approval` until Justin approves; `process-scheduled-posts` and `auto-repost` cannot publish those rows early; one approved post is live on one platform; attention from posted rows feeds Pulse and the SKU score; creative spend is on Higgsfield's own budget, not the Super pool; `generate-social-image` stays off.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 9, 10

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

## How to execute

1. Auto-chain stays off until promotion.
2. Phase 1 does not promote unless plans 17 and 20 are Done and the $200 gate passes, or the owner overrides in writing.
3. One PROMPTS block per chat.
4. Phases 9 and 10 wait for Auto and the owner.
5. Close updates this README, both plan indexes, and the roadmap.

## ENDGAME notes

ENDGAME's social row matches this gate and the Higgsfield lean. It does not set a monthly creative dollar cap. That cap stays an owner number. No Higgsfield client exists in the repo today (search hits are docs only).
