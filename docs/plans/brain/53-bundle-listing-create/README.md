# KK Brain — bundle listing create

**Goal:** After a single listing is live, create a bundle listing when the team marks it or the profit check says the pack is worth selling, create the pack product when it is missing, and publish the complete pack on eBay and the KK site.

**Done when:** A team mark or a passing profit check can start a pack; no pack is created at receive time; a missing pack product, variant and virtual bundle rules are created before listing; pack quantity comes from plan 48 channel sync availability; every pack price is above the plan 54 hard floor summed across its members; frozen coins, DO-NOT-LIST, backorder and VeRO-risk licensed items are never bundled; a complete allowed pack publishes without Confirm; a missing required field holds the pack with one notice; live proofs are in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-14 (t183u): next batch of 5 brain plans, done the same way as 42/45/31/50/39; auto-approve everything, ask nothing, use as little usage as possible. It does not lift DO-NOT-LIST, site-only backorder, the frozen coin listings, real-photo-only, IP/VeRO rules, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · bundles [`../15-bundles-engine/README.md`](../15-bundles-engine/README.md) · qty sync [`../48-sale-channel-qty-sync/README.md`](../48-sale-channel-qty-sync/README.md) · listing create [`../52-listing-create-after-receive/README.md`](../52-listing-create-after-receive/README.md) · price floor [`../54-price-ads-offer-optimizer/README.md`](../54-price-ads-offer-optimizer/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-14 (what changed and why)

Phases went from **20 to 6**.

| Finding | Change |
|---|---|
| 20 phases with separate schema, SQL checks, choice, shell, publish, holds, catalog, runbook and offline proof jobs. | Merged into 6: promote and findings; schema and SQL checks; pure pack rules; shell, publish, holds, nightly, catalog and runbook; apply, deploy, smoke and arm; push and close. Offline proofs are folded into each phase's exit. |
| The plan 15 profit bar did not name the plan 54 hard floor. | Every pack price must be above the plan 54 hard floor summed across its member units (landed cost, fees, ads, label). A floor that cannot be computed refuses. |
| Coins were not named. | Frozen coins KK-0067, KK-0069 and the Lucky Set KK-0067-0069B are never bundle members or packs. |
| Photos and IP were not named. | Pack photos are real item photos of the members only (existing member photos or a real photo of the packed items), never generated. No VeRO-risk licensed characters or brand misuse in pack title, specifics or photos. |

## Locked decisions (audited 2026-12-14)

| Topic | Decision |
|---|---|
| Depends | Plans 15, 07, 09 Done. Plan 48 sync supplies pack quantity. |
| Who / when | Team mark or profit check; a team mark still needs the profit check. Start only after the single is live; a profit-check pack also needs at least one non-cancelled sale of that single. |
| Kind | Same-item 2-pack preferred; mixed pack only when marked or clearly worth selling. No combination explosion. |
| Worth selling | Plan 15 bar (about $2 expected profit per sale, beats singles sold separately) AND price above the summed plan 54 hard floor of member units. |
| Price floor | Sum of plan 54 `hardFloorCents` per member unit, using the same cost, fee, ad and label inputs. Unknown cost refuses. |
| Shell | Create missing pack product, one variant, and active `inventory_bundle_rules` `virtual_bundle`. Same-item 2-pack code `<single code>B` when free. Never reuse KK-0016B, KK-0017B, KK-0059B. |
| Stock | Pack quantity only from `get_channel_sync_available_qty` for the pack variant (plan 48). Null, error or 0 holds the pack. Virtual bundle rules keep pack stock tied to members. |
| Guards | Fail closed unless pack and every member have `ebay_do_not_list === false`. Refuse backorder / hack-order members, frozen coins, open experiments, and VeRO-risk licensed characters (reuse plan 49 brand/licensed term check). |
| Photos | Real item photos only. |
| Publish | Create and publish without Confirm when ready. Keep plan 15 preview/Confirm for a person. eBay and KK site only. |
| Locked packs | Do not reprice or relist KK-0016B, KK-0017B, KK-0059B; no second listing when the pack is already active. |
| Weak pack | Leave listed; revive may pick it up. Never end a pack. |
| Cap | At most 2 pack listings per night. |
| Flag | `bundle_listing_auto` seeded false; smoke may create with `is_test` true. |
| Cron | `brain-bundle-listing-create-daily`, 5:30 AM ET (`30 9,10 * * *` with ET hour guard), body `{"mode":"bundle_listing_create"}`, `x-cron-secret` header, timeout 120000. |
| Host | Mode `bundle_listing_create` on `brain-ebay-pulse` calling `bundle_create_auto` on `brain-safe-act`. No new Edge function. |
| Notices | One bell per held pack per Eastern day, theme `bundle_draft`. Failed run: health note dedupe `bundle-listing-create-fail:<eastern_date>`. |
| Migration | Prefix `20270238` (free on 2026-12-14). |

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, `products.html` or `listingDraft.js`. Never auto-end a listing.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/bundle-listing-create phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-14 (phase 1, read-only): plans 15, 07, 09 Done; plans 48, 52, 54 Done. `_shared/brainBundleCreate.ts` and `_shared/brainPriceFloor.ts` exist. 12 active virtual bundle rules. Existing B packs: KK-0016B, KK-0017B, KK-0059B active; KK-0034B not listed; Lucky Set KK-0067-0069B active (frozen). Migration prefix `20270238` free. Only plan 20 is Active elsewhere and it does not edit these files. Untracked plan docs backed up to `%TEMP%\kk-backup-plan53-*` before rewrite.