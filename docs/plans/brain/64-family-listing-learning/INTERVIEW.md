# Plan 64 interview

Living notes for the family-listing-learning draft. Owner answers close a question. Closed answers move into README Locked decisions with a date.

**Interview status:** Locked (2026-12-16)

## Already agreed (chat 2026-12-16)

- Per-SKU experiments stay the judge.
- Same-family listings should share lessons so each SKU does not rediscover the same title style from zero.
- Transfer the style and type of a winning title, adapted to the receiving listing’s true facts.
- Do not run one blurry experiment across competing sibling listings.
- Speed matters. Reckless catalog-wide rewrites do not.

## Round 1 questions

See README Open questions 1–12.

## Round 1 answers (2026-12-16)

| Question | Owner answer |
|---|---|
| Family key | Product type: beanie, charm keychain, coin, bag, and so on |
| v1 levers | Everything except price, ads, and Best Offer |
| Sibling timing | Only when that sibling’s own optimizer turn arrives |
| Cause-first | Yes. Category, aspects, stock, duplicate, and missing photos get fixed or held first |
| Groups and frozen coins | Owner delegated: make v1 the best complete version, assuming there may be no v2 |
| Plan slot | Keep drafting. Do not promote until more interview rounds finish |

### Delegated call: variation groups and frozen coins

v1 includes variation groups as one listing each. A group title or photo change is one experiment, and every written title or specific must stay true for every variant option. Frozen coins may teach. They never receive a write. A frozen coin can teach an **observational prior** from its live title, photos, and traffic. It cannot teach an experiment `keep`, because this plan never changes a frozen listing. Do-not-list coins stay fully out, including as teachers.

## Round 2 answers (2026-12-16)

| Question | Owner answer |
|---|---|
| Transfer evidence | A real keep, plus the teaching listing had enough impressions to mean something |
| Observational priors | Yes, as a weak prior only. A later keep can upgrade it |
| Transfer cap | Share the existing optimizer cap |
| Probe freeze | Every eligible sibling in that product-type family |
| Create-time priors | Yes. New listings start from the family pattern plus true facts |
| Auto vs Confirm | Same auto path as today’s optimizer writes |

## Round 3 answers (2026-12-16)

| Question | Owner answer |
|---|---|
| Impression floor | 200 impressions |
| Family grain | Tight types |
| Season priority | In-season families get probe priority |
| Starved listings | Hold title/photo experiments and log starved |
| Sibling revert | Demote the family pattern immediately |
| Revive vs freeze | Freeze wins |

## Round 4 answers (2026-12-16)

| Question | Owner answer |
|---|---|
| Live title source | Read the live eBay title from `get_item` first |
| Impression window | Trailing 30-day impressions |
| Observational bar | At least 200 impressions and CTR at or above the family median |
| Packs | Packs are their own tight family |
| Pattern age | Title shape stays; seasonal keywords expire with the season |
| Aspects | Fill missing required specifics from the family, then still judge that listing’s own experiment |

## Working family seed (phase 1 must confirm)

Tight types from the 2026-12-15 visibility table, not locked:

- beanie: KK-0017, KK-0016, KK-0022, KK-0035, KK-1012, KK-1013
- earflap beanie: KK-0001
- balaclava: KK-0070
- beanie pack: KK-0017B, KK-0016B
- charm keychain: KK-0059, KK-0072, KK-0013, KK_0066, KK_0064, KK-0023, KK-0008, KK-0071
- charm pack: KK-0059B
- wristlet keychain: KK-0043, KK-0042, KK-0041, KK-1053
- carabiner keychain: KK-0073
- coin: KK-0067, KK-0069 (frozen teachers / read-only)
- coin pack: KK-0067-0069B (frozen)
- bag, necklace, bracelet, belt, pin, plush, hardware: remaining SKUs, each their own tight type

## Round 5 answers (2026-12-16)

| Question | Owner answer |
|---|---|
| Starved number | Hold below 50 trailing 30-day impressions. 50–199 may self-test. Teaching still needs 200 |
| Near-duplicates | Hold the weaker listing until the owner marks the canonical listing. Never auto-end |
| Category inherit | Inherit through the plan 61 path, then still run that listing’s own experiment |
| Family median CTR | Only family listings with at least 200 trailing 30-day impressions |
| Descriptions | Same family-pattern rules as titles |
| Interview close | Lock the interview if round 5 landed cleanly. Keep the plan Not started until promote |

Derived lock: if a family has fewer than two listings with 200 trailing impressions, write no observational prior.

## Candidate speedups still in play

README table rows 1–15. Parked list stays parked unless the owner reopens a row.

## Notes for later rounds

- Coin family may be a weak v1 probe set because the live novelty coins are frozen. Beanies and charm keychains have more eligible listings and more traffic split.
- KK-0069 is frozen by later optimizer plans even though the 2026-12-05 do-not-list note called novelty coins listable. Family learning follows the later frozen-coin lock.
- Plan 49 currently skips variation groups. v1 family learning includes groups, so implementation must lift that skip only for eligible group listings and keep one experiment per group listing.
- Plan 54 already refuses a price/ads/offer test while a title test is open, and plan 49 skips a SKU with any open experiment. Family freeze is an extra same-lever hold across siblings, not a new multi-lever lock on one SKU.
