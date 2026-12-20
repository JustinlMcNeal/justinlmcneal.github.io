# KK Brain — family listing learning

**Goal:** Speed up listing optimization by applying a proven change to every eligible listing of the same product type, with a harm watch instead of a fresh experiment, and refusing patterns that failed.

**Done when:** A plan 67 `target_keep` on one eligible listing writes a family pattern; a real `revert` refuses that pattern on sibling listings in the same tight family and lever; on its next optimizer turn each eligible sibling receives the adapted change under a harm watch, not a new keep test; a harm on a sibling reverts that sibling and demotes the pattern; siblings stay frozen on that lever while a family probe is active; `inconclusive`, `neutral_keep`, and `not_enough_traffic` never transfer; exact title strings are never copied onto another listing; cause-first and near-duplicate holds block transfers as locked; frozen coins, do-not-list, backorder, and IP-risk listings never receive a transfer write; existing plan 49 / 51 / 61 caps and floors still hold; live proofs are in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-20)

## Amendment 2026-12-20 (owner, with plan 67)

Justin changed the core rule on 2026-12-20 while designing [plan 67](../67-data-based-experiment-stops/). These rows **override** any earlier lock, working lock, Done-when text, or PHASES text that says otherwise.

| Topic | New decision | Replaces |
|---|---|---|
| Transfer | A proven change is **applied** to every eligible same-product-type sibling on that sibling's optimizer turn. No fresh keep test on the sibling. | "Share priors, not verdicts"; "Confirmation: receiving SKU still opens a normal experiment" |
| Harm watch | Each transfer opens a `rules_version = 2` experiment row marked as a family watch (the lever stays the same). It can only close as `revert` on plan 45 early harm or plan 67 harm, or as `keep` at the plan 67 target or cap. No 30% bar. A harm revert demotes the pattern immediately. | Per-SKU keep/revert on the receiving listing |
| Teaching evidence | A plan 67 `target_keep` is enough. The 200-impression teaching floor is dropped. | "Transfer evidence" and "Impression window" rows (200 trailing impressions) |
| What never teaches | `inconclusive`, `neutral_keep`, `neutral_revert`, and `not_enough_traffic`. | "inconclusive never transfers" (extended) |
| Starved hold | Replaced by the plan 67 start gate for experiments. Transfers may still land on a quiet listing once cause-first is clear. | "Starved hold" (< 50 impressions) |
| Photo priors | Brighten-only and secondary-photo reorder are retired (plan 67). Photo priors cover main-image swap and unused-real append only. | Phase 6 "reorder" prior |
| Order | Plan 67 runs first. This plan stays Paused until plan 67 closes. | Active since 2026-12-16 |

Everything else stays locked: tight product-type families, packs as their own family, levers (titles, descriptions, photos, category, specifics; no price / ads / Best Offer), live eBay title from `get_item`, distinguishing tokens, no exact-copy, probe freeze, cause-first, near-duplicate holds, protected listings, shared nightly cap, no new Edge function.

**Interview status:** Locked (2026-12-16).

**Auto-chain:** off

**Gated phases:** 11, 12, 13 (apply / deploy / live smoke / scoped push). Confirm at promote.

**Auto-run-gated:** on

**Gated-run note (2026-12-20):** Phase 12 writes one adapted title to a live eBay sibling (live marketplace write), so gated phases stay owner-go. Phases 11 and 13 are internal infra; phase 12 needs Justin go. Update 2026-12-20: Justin explicitly approved Phase 12 (live eBay smoke write + restore) and Phase 13 (scoped push + close); Auto-run-gated turned on.

**Depends (working):** Plans 07, 28, 44, 45, 49, 51, 52, 61, 62 Done. Plan 54 stays the price/ads judge and is not a family-transfer writer. Plan 63 may stay Active; this plan must not rewrite Activity choice rules. Plan 52 / 28 create drafts inherit family patterns.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`INTERVIEW.md`](INTERVIEW.md) · learning loop [`../07-learning-loop/README.md`](../07-learning-loop/README.md) · experiment review [`../45-experiment-review/README.md`](../45-experiment-review/README.md) · text optimizer [`../49-listing-text-optimizer/README.md`](../49-listing-text-optimizer/README.md) · photo optimizer [`../51-listing-photo-optimizer/README.md`](../51-listing-photo-optimizer/README.md) · price optimizer [`../54-price-ads-offer-optimizer/README.md`](../54-price-ads-offer-optimizer/README.md) · visibility [`../61-ebay-visibility-triage/README.md`](../61-ebay-visibility-triage/README.md) · listing create [`../52-listing-create-after-receive/README.md`](../52-listing-create-after-receive/README.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Today each SKU rediscovers the same listing lesson alone. Plan 07 allows one open experiment per SKU. Plan 49 drafts a title from that SKU’s own sales, champion, and lost fingerprints. A keep or revert on one coin does not change what the next coin tries.

That is the right judge. It is a slow teacher. Plan 61’s 2026-12-15 snapshot: 11 listings hold 77% of impressions; 25 listings sit under 50 impressions; eBay units in the prior 30 days were 8. Most windows will close thin. Serial per-SKU exploration burns 10–14 day title windows on styles a sibling already proved or already lost.

The owner idea (2026-12-16): if a title style works on one coin, adapt that same style onto another coin in the same category, without running a second blind title search from zero.

Working answer from that interview: share **priors**, not **verdicts**. A sibling keep is evidence about the family. The receiving SKU still needs its own experiment.

## Working locks (owner agreed in chat 2026-12-16; still interview-open until dated in Locked decisions)

| Topic | Working decision |
|---|---|
| Judge unit | One SKU, one lever, one experiment. Family learning never issues a shared keep / revert across SKUs. |
| What transfers | Pattern and structure, plus SKU-true facts. Exact title, description, or photo set from another listing does not copy. |
| What does not transfer | `inconclusive`. A change left live after a thin window is a local rest, not a family lesson. |
| Failed patterns | A family `revert` becomes a family refusal for that lever and pattern, not only that SKU. |
| First sibling draft | Prefer the adapted family pattern over a fresh blind rewrite. |
| Confirmation | The receiving SKU still opens a normal per-SKU experiment after the write. |
| Probe freeze | While one eligible SKU is probing a family pattern on a lever, sibling SKUs stay frozen on that same lever. |
| Family key | Tight product family. eBay category id alone is too loose: plan 61 found clasp hooks, a D-ring, and plushies sitting in keychain category `45237`. |
| Distinguishing tokens | Adapted titles keep design-specific tokens so sibling listings do not become search clones. |
| Protected listings | Frozen coins KK-0067, KK-0069, Lucky Set KK-0067-0069B, do-not-list, backorder, and IP-risk SKUs never receive a transfer write. |

## Candidate speedups (brainstorm, not locked)

These are the extra moves that look smart without a blurry test. Each one is an interview item until locked or parked.

| # | Move | Why it speeds learning | Why it stays honest |
|---|---|---|---|
| 1 | Family pattern memory | Stops every sibling from rediscovering the same title or photo shape | Transfer is a prior; the SKU experiment still judges |
| 2 | Family refusals | A stuffed or vague loser is not retried across the family | Refusal needs a real `revert`, not a thin `inconclusive` |
| 3 | Cause-first queue | Plan 61 already names category, aspects, photo, title-front, qty, duplicate causes. Fixing search placement first stops a 14-day title test on a listing eBay is barely showing | The experiment still runs after the blocking cause is gone |
| 4 | Probe on the traffic-rich sibling | Family lessons need sample size. Probe the listing that already has impressions, then adapt onto quieter siblings | One probe, siblings frozen on that lever |
| 5 | In-season family priority | Beanies in December already own most impressions. Optimize the family that can actually produce a keep | Season tilt never overrides do-not-list, frozen, or floor |
| 6 | Live eBay title in the brief | Plan 61 noted the DB often has the site name, not the live eBay title. Drafting from the wrong string wastes a window | Read `get_item`; invent no title |
| 7 | Visibility-starved rest | A title window on 2 impressions cannot teach profit. Hold the experiment until the listing is findable, or close it as starved rather than champion-rest | `inconclusive` stays local; do not transfer starvation |
| 8 | Duplicate / near-duplicate stop | KK-1012 sits next to KK-0017. Optimizing both as independent coins splits already-thin traffic | Flag and hold; never auto-end a listing |
| 9 | Variation-group title as one listing | Plan 49 skipped groups. A group listing is already one experiment surface | Still one lever, one window; interview must say in or out |
| 10 | Create-time family prior | New listings in a known family can start with the family title shape and SKU facts, instead of a blank first draft | First live window is still that SKU’s baseline |
| 11 | Photo-style prior, not photo copy | Hero reorder or unused-real coverage that kept on one beanie can be the first try on a sibling beanie, using that sibling’s own real photos | Real-photo-only rule from plans 51 / 62 stays |
| 12 | Price band as a local starting hint | Family recent sold prices can seed plan 54’s target, then plan 54 still clamps to the hard floor | Never copy another SKU’s live price onto this SKU |
| 13 | CTR as early harm, profit as keep | Title and photo can fail fast on a clear CTR collapse when impressions exist. Keep still needs settled profit | Do not promote a CTR bump to keep |
| 14 | Family transfer cap | Even good transfers are listing writes. Cap adapted writes per night so the catalog does not churn | Existing 3-write optimizer caps remain the outer limit |
| 15 | Activity “learned from” | A transfer write should say which SKU taught the pattern, so a later revert is diagnosable | Activity stays a happened experiment, not a new Approve unless interview says so |

Parked as too blurry or too fast unless the owner reopens them:

- One shared experiment across five coins
- Copying a winning title string onto a sibling
- Changing every sibling the same night a probe keeps
- Transferring price, ads, or Best Offer as family law
- Skipping the receiving SKU’s experiment
- Treating `inconclusive` as a family win
- Auto-ending duplicates

## Not this plan

- Shared keep / revert verdicts across SKUs
- Copying exact titles, descriptions, or photo sets from one SKU onto another
- Auto-ending, merging, or withdrawing listings
- New Edge function
- Amazon, TikTok, Walmart, or KK site title rewrites
- Image generation, scraping, spend, customer email or push
- Reopening plan 07’s one-open-per-SKU lock
- Raising plan 49 / 51 / 54 nightly write caps unless a later lock says so
- Plan 63 Activity Approve/Deny rules, except showing a family-learning happened row if that surface is needed

## Locked decisions

Interview still open. Date each row when the owner closes it.

| Topic | Decision | Date |
|---|---|---|
| Parallel | Up to 3 chats when PHASES Parallel allows; shared optimizer, pulse, and safe-act files are `solo` | 2026-12-16 draft |
| Interview gate | No implementation phase runs while Interview status is Open | 2026-12-16 draft |
| Plan slot | Owner promoted 2026-12-16 after the conflict check. Auto-chain stays off. Auto-run-gated stays off | 2026-12-16 |
| Cross-plan files | Phase 1 is read-only plus this plan’s own docs. Later solo phases that edit `brain-ebay-pulse`, `brain-safe-act`, listing-create, revive, or `activityCopy.js` wait if plan 63 phase 3 or plan 65 phases 3/5/6 are editing those files. Plan 65 keeps the $2 floor and price/ads path. Plan 63 keeps Activity choice rules | 2026-12-16 |
| Family key | Product type: beanie, charm keychain, coin, bag, and so on. eBay category id is a hint, not the family | 2026-12-16 |
| v1 levers | Titles, descriptions, photos, category, and item specifics. Price, ads, and Best Offer stay out of family transfer | 2026-12-16 |
| Sibling timing | A sibling inherits a family prior only when that sibling’s own optimizer turn arrives | 2026-12-16 |
| Cause-first | Category, aspects, stock, duplicate, and missing-photo causes block a title or photo experiment until fixed, held, or marked no-lever | 2026-12-16 |
| Variation groups | In, as one listing each. One experiment. Written title and specifics stay true for every variant option | 2026-12-16 |
| Frozen coins | May teach observational priors from live title, photos, and traffic. Never receive a write. Cannot teach an experiment `keep` | 2026-12-16 |
| Do-not-list coins | Fully out, including as teachers | 2026-12-16 |
| Function cap | No new Edge function. Hosts stay `brain-ebay-pulse` and `brain-safe-act` | 2026-12-16 draft |
| Marketplace writes | Only through existing plan 49 / 51 / 61 writers, plus plan 54 only for its current price/ads path which this plan does not family-transfer. Caps, floors, undo, and restores stay | 2026-12-16 draft |
| Never touch | Do-not-list, frozen-coin writes, backorder, IP-risk, 0 stock | 2026-12-16 draft |
| Transfer evidence | A family pattern may teach siblings only after a real `keep` on a teaching listing that also had at least 200 impressions. | 2026-12-16 |
| Product-type grain | Tight types. Beanie, balaclava, charm keychain, wristlet, coin, bag, and similar stay separate families. | 2026-12-16 |
| Season priority | In-season families get probe priority. Cause-first, freeze, and protected-listing rules still win. | 2026-12-16 |
| Starved listings | If cause-first is clear and the listing still has tiny impressions, hold the title or photo experiment and log it as starved. | 2026-12-16 |
| Sibling revert | If an adapted pattern later reverts on a sibling, demote that family pattern immediately. Stop teaching it until a later keep restores it. | 2026-12-16 |
| Revive vs freeze | Family freeze wins. Revive waits until the family probe closes. | 2026-12-16 |
| Live title source | Every family rewrite reads the live eBay title from `get_item` first. The site name alone is not a draft source. | 2026-12-16 |
| Impression window | The 200-impression teaching floor uses trailing 30-day impressions on the teaching listing. | 2026-12-16 |
| Observational bar | A live listing may become a weak observational prior only with at least 200 trailing 30-day impressions and CTR at or above that family’s median. | 2026-12-16 |
| Packs | Packs are their own tight family. A beanie 2-pack is not the same family as a single beanie. | 2026-12-16 |
| Pattern age | Title shape stays after a season ends. Seasonal keywords expire with the season. | 2026-12-16 |
| Aspects fill | Missing required specifics may be filled from the family’s usual true values. If a write happened, that listing still runs its own experiment. | 2026-12-16 |
| Starved hold | Hold title and photo experiments while trailing 30-day impressions are below 50. From 50 to 199 a listing may test itself. A keep still cannot teach until 200. | 2026-12-16 |
| Near-duplicates | Hold the weaker listing’s title and photo experiments until the owner marks the canonical listing. Never auto-end. | 2026-12-16 |
| Category inherit | A plan 61 category-cause listing may inherit the family’s usual category through the plan 61 path, then still run its own experiment. | 2026-12-16 |
| Family median CTR | Compute the observational median only from family listings with at least 200 trailing 30-day impressions. If fewer than two such listings exist, write no observational prior. | 2026-12-16 |
| Descriptions | Descriptions follow the same family-pattern rules as titles. | 2026-12-16 |
| Interview close | Round 5 landed cleanly. Interview status is Locked. Owner promoted 2026-12-16. | 2026-12-16 |
| Observational priors | A live high-traffic listing may shape the first draft as a weak prior. A later keep upgrades it. Observational priors never count as family `keep` or family refusal. | 2026-12-16 |
| Transfer cap | Adapted sibling writes share the existing optimizer nightly cap. Still one lever and one experiment per SKU. | 2026-12-16 |
| Probe freeze | While one listing is probing a family pattern, every eligible sibling in that product-type family stays frozen on that same lever. | 2026-12-16 |
| Create-time prior | New listings in a known family start from the family pattern plus that item’s true facts. Weak observational priors may shape that first draft. The first live window is still that listing’s own baseline. | 2026-12-16 |
| Auto path | Family-adapted writes use the existing optimizer auto path, caps, undo, and experiment. Activity shows them as happened events. | 2026-12-16 |

## Open questions

None. Interview locked 2026-12-16. Later owner mark still needed at runtime: canonical listing for a near-duplicate pair.

## Constraints

- Planning may edit this folder, indexes, and roadmap. Planning does not implement feature code or live marketplace writes.
- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. Migration prefix is chosen in phase 1 after checking free `2027025x` values.
- No `node:*` imports under `supabase/functions`. Never print secrets or buyer names. Never delete uncommitted files; back up before cleanup.
- Do not touch plan 20 files, `products.html`, or `listingDraft.js`.

## How to execute

1. Interview is locked. Do not reopen Locked decisions.
2. Promoted 2026-12-16. Auto-chain stays off. Auto-run-gated stays off. One phase per chat.
3. Slug `Do KK brain/family-listing-learning phase N`, one phase per job.
4. Close phase marks this README, the brain index, the top index, and the roadmap Done.

## Working catalog facts (from plan 61 findings, 2026-12-15; re-read in phase 1)

- Listable active eBay listings: 47.
- Beanies / hats category `45230`: 10 listings. In-stock winter beanies own most impressions.
- Keychains / charms category `45237`: 21 listings, median impressions 2. Several members look miscategorised.
- Coins category `175662`: frozen elephant coin KK-0067, koi coin KK-0069, Lucky Set KK-0067-0069B. Adult do-not-list coins stay off eBay.
- Cohort A listings with weak title-front CTR include KK-0017, KK-0016, KK-0059, KK-0072.
- Near-duplicate: KK-1012 vs KK-0017.
- Live eBay titles are often missing from the DB; site names are shorter than live titles.

## Phase 1 findings

Run 2026-12-16 (phase 1, read-only SELECT plus file/index checks). No SQL apply, no deploy, no listing write.

**Promote / depends:** Owner go 2026-12-16. Interview Locked. Status Active on this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. Auto-chain off. Auto-run-gated off. Depends plans 07, 28, 44, 45, 49, 51, 52, 61, 62 all start with `Done`.

**Conflict check:** Plan 20 is Active and docs-only (phase 12 waits for the 30-day window). Plan 63 is Active with phases 1–2 Done and phase 3 Not started; remaining 63 work will edit pulse, listing-create, and Activity writers. Plan 65 is Active with phase 1 Done and phases 2+ Not started; later 65 phases edit floor/price files, `brain-ebay-pulse`, and `brain-safe-act`. Plan 64 phase 1 does not edit those files. Later 64 solo phases that edit pulse, safe-act, listing-create, revive, or `activityCopy.js` wait if 63 phase 3 or 65 phases 3/5/6 are in flight. Product split holds: 65 owns the $2 floor and price/ads; 64 does not family-transfer price, ads, or Best Offer; 63 keeps Activity choice rules; 64 phase 9 only adds happened-row copy.

**Catalog (live 2026-12-16):** 47 active eBay listings with a listing id. 22 variation groups, 25 singles. 0 do-not-list and 0 site-only backorder among those 47. Frozen coins: KK-0067, KK-0069, KK-0067-0069B. Triage `site_stock` is 0 on KK-0001, KK-0012, KK-0016B, KK-0017B, KK-0035, KK-0059B, KK-0067-0069B. `v_inventory_channel_sync_candidates` is variant-grained (122 joined rows) and is not a listing count.

**Traffic:** `brain_ebay_listing_traffic` still holds 2 days only (2026-12-13 and 2026-12-14), 94 rows. `v_brain_visibility_triage` 30-day sums are those 2 days. 19 listings have stored impressions >= 200. 25 listings have stored impressions < 50. Later phases must not invent missing traffic days. Starved hold uses the stored count. Teaching still needs 200 stored impressions.

**Family map (tight types, confirmed from live names):**
- beanie: KK-0016, KK-0017, KK-0022, KK-0035, KK-1012, KK-1013
- earflap beanie: KK-0001
- balaclava: KK-0070
- beanie pack: KK-0016B, KK-0017B
- charm keychain: KK_0064, KK_0066, KK-0008, KK-0013, KK-0023, KK-0045, KK-0051, KK-0059, KK-0071, KK-0072, KK-1052
- charm pack: KK-0059B
- wristlet keychain: KK-0041, KK-0042, KK-0043, KK-1053
- carabiner keychain: KK-0073
- coin (frozen teachers): KK-0067, KK-0069
- coin pack (frozen): KK-0067-0069B
- bag: KK-0002, KK-0006, KK-0020
- bracelet: KK-0010, KK-0014
- necklace: KK-0015, KK-0039
- belt: KK-0029, KK-0031
- pin: KK-0032
- plush: KK-0009, KK-0046
- hardware: KK-0018, KK-0019, KK-0028, KK-0099
- fidget: KK-0012

Near-duplicates to hold until the owner marks canonical: KK-1012 vs KK-0017; KK-0028 vs KK-0099.

**Experiments / text:** `brain_listing_text_champions` is empty. `brain_listing_text_trials` has 9 live title trials (KK-0008, KK-0019, KK-0028, KK-0046, KK-0069, KK-0071, KK-0073, KK-1013, KK-1052). Open real experiments include those title windows, plus price/ads/image/multi-buy/site-price rows. KK-0069 has a live title trial and an active title experiment even though later optimizer plans freeze that coin. Family learning must refuse new frozen-coin writes and must not treat a frozen listing as a teaching `keep`.

**Live titles:** products has no live eBay title column. Stored live titles exist on `brain_listing_text_trials.after_text` for the 9 title trials. Other listings still need `get_item`. Site names stay shorter than those live titles.

**Visibility findings:** `brain_visibility_findings` has 0 rows. Cause-first must read `v_brain_visibility_triage.issue_flags` plus plan 61 cause rules until findings rows exist. Photo `low_image_count` is already on the triage view.

**Writers:** Plan 49 text = `listingTextOptimize.ts` / `brain-safe-act` `listing_auto` / pulse `listing_text_optimize`. Plan 49 still refuses `ebay_item_group_key` (`variation_group`). Plan 64 later lifts that skip only for eligible group listings. Plan 51/62 photos = `listingPhotoOptimize.ts` / `image_auto` / pulse `listing_photo_optimize`. Plan 61 category/aspects = pulse `visibility` plus `ebay-manage-listing`. Frozen refuse helpers already exist as `FROZEN_COIN_SKUS` / `PROTECTED_COIN_SKUS`.

**Schema:** Repo migration files include `20270250_brain_activity_choices.sql`. No `20270251*` file yet; plan 65 reserved `20270251`. Plan 64 uses prefix `20270252`. Applied `schema_migrations` versions are older than these repo prefixes; that is expected because Brain SQL is applied with `brain-exec-sql`, not `supabase db push`.


## Phase 2 output

Written 2026-12-20. Nothing applied, deployed, or pushed.

- `FAMILY-MAP.md`: tight product-type family map, 48 active listings, 22 variation groups counted as one listing each, packs in their own families, frozen coins KK-0067 / KK-0069 / KK-0067-0069B teach only. KK-0067B (new since phase 1, 0 stock, not named in the frozen lock) is held out pending an owner call.
- `supabase/migrations/20270252_brain_family_listing_learning.sql`: STATUS NOT APPLIED. Tables `brain_family_members` (seeded map), `brain_family_patterns`, `brain_family_refusals`, `brain_family_transfers`. RLS on; admin SELECT and service_role ALL; anon revoked. Reflects Amendment 2026-12-20.
- `scripts/supabase/brain-family-listing-learning-check.sql`: SELECT only. Runs before apply (tables read false).
- `scripts/supabase/brain-family-listing-learning-selftest.sql`: rolled-back selftest for gated phase 11.
- `scripts/supabase/brain-family-listing-learning-rollback.sql`: drops the four plan 64 tables; owner request only.


## Phase 8 output

Written 2026-12-20. Nothing applied, deployed, published, or pushed.

- `supabase/functions/_shared/familyListingLearningCreate.ts`: pure create-time family title prior. New SKU family = brain_family_members, then the family map, then tight name keywords (packs own family, coins never inferred). Proven pattern first, weak observational prior second; refusals / demoted ignored. Title uses only this product's facts plus in-season keywords; group drafts never name one variant; clone of a sibling / teacher refused; DNL, frozen coin, backorder, IP risk refused. Loader returns null when tables are missing (title stays the product name).
- `brainListingCreateDraft.ts` unchanged (plan 28 import lock). `applyFamilyCreateTitle` sets the title on the builder result only when the draft passed every guard. Price / floor untouched.
- `brain-safe-act/index.ts`: plan 52 / 28 preview, confirm, and publish apply `loadFamilyCreateContext` + `applyFamilyCreateTitle` (live after gated phases 11 / 13 deploy).
- Selftest `node scripts/brain/64-family-create-prior-selftest.mjs`: 42 passed, 0 failed. Regression: plan 52 (188), 53 (112), 28 p6 (33), 64 core (26), text (47), cause gate (32) exit 0. Plan 28 p7 (1 fail) and p14 (2 fails) fail the same way with the pre-phase files, so not from this phase.

