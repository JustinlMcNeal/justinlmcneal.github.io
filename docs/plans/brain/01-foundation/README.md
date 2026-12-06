# KK Brain — foundation (planning)

**Goal:** Capture the Brain vision and enough locked design that later eBay Pulse / channel-pod work can start without re-litigating org shape, profit rules, or fiscal gates.

**Done when:** Vision + architecture docs exist; interview locks are in README; SKU score + revive/propose-end sketch agreed; packing-slip / site-promo marketing context documented; Brain dashboard/log brainstorm noted; open questions either locked or parked with owners; a named follow-on plan for **eBay Pulse v1** (sense → propose → optional act) is written into roadmap/handoff — **no bot deploy required in this plan**.

**Status:** Done (2026-12-05)

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`VISION.md`](VISION.md) · [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`AUTONOMY.md`](AUTONOMY.md) · [`FISCAL.md`](FISCAL.md) · [`HANDOFF.md`](HANDOFF.md) · [`PULSE-V1-SCOPE.md`](PULSE-V1-SCOPE.md) · [`MARKETING-CONTEXT.md`](MARKETING-CONTEXT.md) · [`FUTURE.md`](FUTURE.md) · follow-on [`../02-ebay-pulse/`](../02-ebay-pulse/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md) · roadmap [`../../roadmap.md`](../../roadmap.md) · domain [`../README.md`](../README.md) · top index [`../../README.md`](../../README.md) · eBay bundles (done) [`../../ebay/01-bundles/`](../../ebay/01-bundles/) · eBay growth ops [`../../../ops/ebay-growth-plan.md`](../../../ops/ebay-growth-plan.md) · Amazon pause [`../../../ops/amazon-sp-api-pause.md`](../../../ops/amazon-sp-api-pause.md)

## Not this plan

- Deploying Cursor Automations / Agent SDK bots to production
- Live eBay/Amazon price, listing, promo, or ad `--apply` from Brain
- Building the Admin “Brain” dashboard UI (design notes only)
- Turning social image generation / Higgsfield back on
- Reopening Amazon SP-API spend before fiscal gates
- Replacing KK admin inventory as source of truth

## Locked decisions

| Topic | Decision | Date |
|---|---|---|
| Working name | **KK Brain** (team / “brain”; dashboard name TBD in brainstorm) | 2026-12-05 |
| Org shape | **Hub + spokes** — shared Core (catalog, stock, CPI, brand, floors logic) + **separate channel pods** (eBay, Amazon, KK site, Social). Not one mega-bot for all platforms. | 2026-12-05 |
| First spoke | **eBay pod first** (pays today); Amazon/Social stubs only until fiscal gates | 2026-12-05 |
| Source of truth | **KK admin inventory system** = stock / product / cost SOT | 2026-12-05 |
| Decision metric | Optimize for **profit after fees, ads, shipping, landed CPI** — not vanity revenue | 2026-12-05 |
| Fiscal gates | **Combined profit** across channels: **~$100/mo** cover Grok → **~$150/mo** Amazon API → **~$200/mo** creative (Higgsfield-class) | 2026-12-05 |
| Soft profit bar | Default **~$2 profit / sale** after fees, ads, ship, landed CPI — **with context**: judge SKU + **bundle/multi-buy path**; don’t force $2 if that price never sells vs market; don’t kill a $0.50 single if its 2-pack clears healthy profit | 2026-12-05 |
| Operator | Solo (Justin); **high autonomy** preferred — ideal end state: Justin mostly **orders stock + packs**; Brain improves listings/ops | 2026-12-05 |
| Notifications v1 | **Email** to `mcneal.justin99@gmail.com` (test delivered 2026-12-05). Slack not used. | 2026-12-05 |
| Digest time | Morning brief, **US Eastern** | 2026-12-05 |
| Pricing posture | Dynamic floors from CPI + fees + soft profit bar; stay competitive; avoid garbage ~$0.13 profit sales | 2026-12-05 |
| SKU death | **Propose end** only after **revive checklist** with recorded results | 2026-12-05 |
| SKU score weights (working) | Heaviest → lightest: **profit contribution** · **sell-through/velocity** · **listing health (CTR/conv)** · **stock-health / hero stockout risk** · **cross-channel upside** | 2026-12-05 |
| SKU score shape | Overall + **per platform** so wins can transfer (e.g. Amazon → eBay) | 2026-12-05 |
| Sacred manual-only | **None named** — photos, ship, Best Offer, novelty ends may be auto within Brain rules + audit log | 2026-12-05 |
| Social creative | Pool dried up; **do not revive** until Higgsfield (or better) + fiscal gate | 2026-12-05 |
| Packing / CTA | See MARKETING-CONTEXT — dual insert: thank-you art + tracked **15% off** QR CTAs | 2026-12-05 |
| Pulse follow-on folder | **`brain/02-ebay-pulse`** (Brain spoke first; `ebay/` stays merchandising/campaigns) | 2026-12-05 |
| Dashboard v1 | **Email + decision log concept**; Admin Brain page = **later plan** after Pulse proves useful | 2026-12-05 |
| Sourcing / parcels (future) | Velocity-based restock; Parcel Planner math + **≤8.5 kg** charged/physical cap; bang-for-buck optimize; Baestao default, other agents OK if cheaper; no IP/branded unless allowed; marketplaces broad, KK site may niche — [`FUTURE.md`](FUTURE.md) | 2026-12-05 |
| Profit number for gates | Owner reads **Orders page revenue/profit**; if wrong, that’s a separate bug to fix — Brain should use same SOT | 2026-12-05 |
| Pulse early acts | First weeks: **safe acts only** (flags, draft titles); price/end stay **propose-only** until trusted | 2026-12-05 |
| Restock trigger | **Formula per SKU** from current stock + units sold in lookback window (no single hard days-of-cover for all SKUs) | 2026-12-05 |
| Sell-through lookback | **30 days primary** for velocity; **90 days secondary** for slow/seasonal SKUs (avoids “dead” false positives on quiet weeks) | 2026-12-05 |
| Parcel cash cap | Soft **$500**; also max **~50% of last 30d Orders profit**; hard **8.5 kg** | 2026-12-05 |
| Velocity spike alerts | Pulse may **email early** when sell-through jumps even if formula isn’t at “order now” | 2026-12-05 |
| Trial SKU budget | **~$50** unknown items per parcel (2–4 trials) | 2026-12-05 |
| Baestao weights | Charged / volume weight usually trustworthy; **Baestao MCP parked until parcel generator** | 2026-12-05 |
| Fiscal gate metric | Orders-page **profit as-is** (order contribution; tools not subtracted) — see PROFIT-SOT.md | 2026-12-05 |
| Pulse email scope | **eBay / Brain Pulse only** for now — no extra KK-site daily digest | 2026-12-05 |
| Inbound lead time | Typical **~7 days** door (shipper-dependent); refine via tracking stats when Baestao MCP exists | 2026-12-05 |
| eBay catalog size (DB) | **~27 active** listings (`products.ebay_status=active`, 2026-12-05); 7 ended; 50 not_listed | 2026-12-05 |
| Returns / cases | **Out of Pulse** — eBay already notifies | 2026-12-05 |
| Best Offer | May be **automated later** within rules | 2026-12-05 |
| Listing photos | Prefer vendor image as baseline → **AI-improved** shots; owner does not plan to shoot products; AI OK if quality is good | 2026-12-05 |
| Pulse cadence | Email **only when there’s something to do** (not empty daily digests) | 2026-12-05 |
| Fulfillment labor | **Justin only** | 2026-12-05 |
| Shippo failures | Rare — **don’t prioritize** in Pulse | 2026-12-05 |
| Creative tool lean | **Higgsfield** favored for product-review / UGC-style AI video; open to better alternatives at gate time | 2026-12-05 |
| Copy changes | Brain may **rewrite + log**; learning loop (change → analytics → keep/revert) to design — see FUTURE | 2026-12-05 |
| New bundles | Brain may **propose/create paths on its own** (still respect profit + do-not-list) | 2026-12-05 |
| Ad rates | Any rate **including 0%** OK if data-driven and **sale stays ≥ soft profit bar** (ads must not make sales negative) | 2026-12-05 |
| Do-not-list / violations | **Never relist** `ebay_do_not_list=true` (Heads/Tail coins KK-0025/0034/0034B/0054; TJ bag KK-0033). Policy doc expand later | 2026-12-05 |
| Pulse timing | Fire **whenever trigger hits** (not morning-only) | 2026-12-05 |
| Buyer messages | Brain **drafts**; Justin **approves**; notify via same channel as Pulse | 2026-12-05 |
| Tax / COGS / books | Brain may **read** later; optimization + tax reports + mileage log = **later** (much already automated) | 2026-12-05 |
| Operator notify surface | Prefer evolve to **KK PWA push + in-app Brain chat** (push already exists in admin Settings); email remains v1 fallback | 2026-12-05 |
| Pulse v1 channel | **Email** until Brain page exists, then PWA push/chat | 2026-12-05 |
| Learning experiments | Prefer **one lever at a time** per SKU; windows by change type (see FUTURE). Avoid stacking title+price+photo same week unless “full relaunch” is explicit | 2026-12-05 |
| Learning windows (working) | **Photos/CTR ~7–10d** · **Title/desc ~10–14d** · **Price/ads ~14–21d** (low volume → longer / inconclusive OK) | 2026-12-05 |
| Buyer-reply notify | **Notify** Justin to approve drafts | 2026-12-05 |
| New bundles to eBay | **Push when math clears** (do-not-list respected) | 2026-12-05 |
| Higgsfield / creative spend | Wait for **~$200/mo** combined profit gate | 2026-12-05 |
| Expenses / mileage | Lives on **expenses page** (needs rework); Brain assists later; geo-fence drop-off = optional later, not required | 2026-12-05 |
| Pulse email volume | **No max** — fire whenever actionable | 2026-12-05 |
| Expenses plan home | **Separate plan** (not inside Brain foundation / Pulse) — e.g. `web/` or `ops/` later | 2026-12-05 |
| Bank connect | **Plaid OK** (DCCU); also explore whatever Grok/Cursor bank connectors exist at build time | 2026-12-05 |
| Supplies logging | Unknown monthly $ — v1 = Justin reports cost / **receipt photo**; auto-categorize later | 2026-12-05 |
| Inconclusive tests | **Keep change + mark inconclusive**; only auto-revert on clear negative (profit/CTR crash). Don’t thrash. | 2026-12-05 |
| Channel default | **List everywhere** unless blocked (policy/IP/do-not-list) or **site-only backorder / no-stock “hack order”** (4–6 wk wait OK on KK, **never** eBay/Amazon) | 2026-12-05 |
| Adult coins | eBay banned / do-not-list; **KK site OK**; Amazon untested — may try when Amazon returns | 2026-12-05 |
| SMS | Existing Twilio feature + past marketing/sign-on bonus; may be off until Twilio funded — Brain can use when live | 2026-12-05 |
| Reviews / coupons | Brain should use **product reviews + coupon use** in scoring / site optimization later | 2026-12-05 |
| Staffing | **Forever solo-shaped** for now (no VA permissions design) | 2026-12-05 |
| Extra channels | **API-required** to sell; **Etsy banned** (non-goal); TikTok Shop interesting TBD; **never in-person** | 2026-12-05 |
| Brand voice | **Chill**; Brain workers get **names/titles** | 2026-12-05 |
| Top risk | **Marketplace ban/strike** ≫ stockout or overspend | 2026-12-05 |
| Social priority | Default push **KK site traffic**; allow **time-boxed campaigns** (e.g. 6 weeks brand followers) with matching creative | 2026-12-05 |
| Seasonality | Brain plans around seasons/holidays (beanies cold, Valentine/Christmas/etc.); parcels may include **~25–50% themed trial** ahead of events | 2026-12-05 |
| Backorder flag | Exists in system (0 stock → storefront backorder); marketplace never for those | 2026-12-05 |
| Brain naming | **Smojo = CEO** (the Grok bot over all departments/managers/workers); name other bots once roles freeze | 2026-12-05 |
| Holiday lead | **~5 weeks** soft default for themed parcel share — not hard law | 2026-12-05 |
| Channel order | **eBay → Amazon → TikTok Shop** (if ever); ignore TikTok until then | 2026-12-05 |
| Policy sniff | Not every tiny edit; **yes when copy/offer could violate ToS** — balance usage vs ban risk | 2026-12-05 |
| Research tools | Owner open to free/available tooling incl. gray-area scrapers; **tension with ban=#1 fear** — see CHANNELS / risk note; prefer low-ban-risk sources first | 2026-12-05 |
| Amazon catalog | **Mirror eBay** as base + **platform-unique experiments**; dual-list when it doesn’t hurt | 2026-12-05 |
| Off-season | May **reallocate** ads/attention/stock targets away from out-of-season SKUs when data says so | 2026-12-05 |
| Dead-stock fire sale | OK on **KK site alone** when it **makes economic sense** (not dump inventory for free); Marketing collab OK | 2026-12-05 |
| Storage | **No hard max** — 100s of units OK if velocity/data backs it | 2026-12-05 |
| Bad reviews | Prefer **stop restocking**; if quality-driven, try **better supplier** before killing forever | 2026-12-05 |
| Gift-season bias | OK to auto-tilt gift-friendly titles/bundles in Dec/Feb-style windows | 2026-12-05 |
| Policy warning | **Understand + correct** the issue — do **not** freeze all writes by default (unless the warning is category-wide / account-level) | 2026-12-05 |
| SMS spend now | **Deprioritize** — money elsewhere; SMS campaigns only when affordable / auto top-up later | 2026-12-05 |
| Weekly state note | **Yes**, but **wait for Brain page** (not repo spam first) | 2026-12-05 |
| Returns packaging tracking | **Not needed** for now | 2026-12-05 |
| Customer PII | Brain/Smojo may use **full order details** when needed for drafts/support | 2026-12-05 |
| Org shape (depts) | **Shared departments** + **platform policy packs** (not a full Listings-eBay + Listings-Amazon clone). Channel pods enforce rules. | 2026-12-05 |
| Supplier quality hunt | **Ping Justin**; optional later **manual “find alts” button** — no auto 1688 hunt by default | 2026-12-05 |
| FX / CNY | **Ignore** for parcel timing | 2026-12-05 |
| Quiet hours | **None** — anytime OK | 2026-12-05 |
| Support voice | **Chill but professional** | 2026-12-05 |
| Gates | Smojo may **suggest** raising $100/$150/$200 when crushed; owner decides | 2026-12-05 |
| Advisor | Extra role/dept for **cross-brand suggestions** (process, tools, adopt service X) — light cadence | 2026-12-05 |
| Usage budget | **Super ~$100/mo**; **weekly** shared pool (15× Plus); at **~70%** pause **heavy** work only — see USAGE.md | 2026-12-05 |
| Crew name | **KK Crew** locked; **Smojo** = CEO | 2026-12-05 |
| Never-auto hard stops | **None** named for now (high autonomy stands) | 2026-12-05 |
| Weekly pool empty | **Wait for reset** — no Brain auto top-up for now | 2026-12-05 |
| Pulse from-address | Keep **current Gmail path** (`mcneal.justin99@gmail.com`) for v1 | 2026-12-05 |
| Pulse 30-day success | **Profit up**, **solid profit plans**, or clear **growth** — any of these counts | 2026-12-05 |
| Docs home until UI | Stay under **`docs/plans/brain/`** until Admin Brain page | 2026-12-05 |
| Interview | **Closed 2026-12-05** — proceed foundation phases / bot build later | 2026-12-05 |
| Bot build approach | Prefer evaluate **premade bot templates** vs scratch when creating Smojo/KK Crew — pick what fits | 2026-12-05 |
| Advisor cadence | **Weekly** | 2026-12-05 |
| Support drafts | **Every** buyer message | 2026-12-05 |
| Smojo UI long-term | Primary = **Brain page**; Cursor = build the system | 2026-12-05 |
| AI image on Super | Counts against shared pool → treat as **heavy**; Higgsfield separate | 2026-12-05 |
| This plan surface | **Docs under `docs/plans/brain/` only** (+ index/roadmap). No feature code. | 2026-12-05 |
| Parallel | Up to 3 chats when PHASES Parallel allows; `solo` never shares | 2026-12-05 |

## Open questions (park until answered)

| # | Question | Notes |
|---|---|---|
| Q1 | ~~Revenue vs profit gates~~ | **Resolved 2026-12-05 — combined profit** |
| Q2 | ~~Soft min profit~~ | **Resolved — ~$2 with bundle/compete context** |
| Q3 | ~~Autonomy caps~~ | **Parked (owner OK 2026-12-05) — none required now; optional seatbelts later (AUTONOMY.md)** |
| Q4 | ~~Dashboard v1~~ | **Resolved — email first; Admin page later** |
| Q5 | ~~Packing CTA offer~~ | **Resolved — MARKETING-CONTEXT**; `direct15` code-wired; **live DB row unknown — ask owner** |
| Q6 | ~~Pulse folder~~ | **Resolved — `brain/02-ebay-pulse`** |
| Q7 | ~~Profit SOT~~ | **Resolved — Orders page profit; fix that page if gates look wrong** |
| Q8 | ~~Buy path~~ | **Resolved — Baestao default; other agents/platforms OK if landed math wins** |
| Q9 | ~~Parcel size~~ | **Resolved — bang-for-buck optimize; hard cap 8.5 kg physical or charged** |
| Q10 | ~~Hard nos / vibe~~ | **Resolved — no IP/branded unless allowed; special ship lines OK to trial; marketplaces broad** |
| Q11 | ~~Hard days-of-cover~~ | **Resolved — per-SKU formula from stock + recent sales** |
| Q12 | ~~Cash vs kg~~ | **Resolved — $500 soft cap + scale to recent profit; 8.5 kg hard** |
| Q13 | ~~Orders profit for gates~~ | **Resolved — profit as-is OK** (see PROFIT-SOT.md) |
| Q14 | ~~KK storefront niche~~ | **Parked (owner OK 2026-12-05) — site pod later** (may niche; not Pulse-blocking) |
| Q15 | ~~Volume weight trust~~ | **Resolved — usually trustworthy** |
| Q16 | ~~Lookback~~ | **Resolved — 30d primary / 90d secondary** |
| Q17 | ~~Profit→parcel spend~~ | **Resolved — ~50% of last 30d profit + $500 soft + 8.5 kg** |
| Q18 | ~~Baestao MCP timing~~ | **Resolved — park until parcel generator** |
| Q19 | ~~Extra digests~~ | **Resolved — Pulse email only for now** |
| Q20 | ~~Lead time~~ | **Resolved — ~7d; tracking-based refine later** |
| Q21 | ~~Listing count~~ | **Resolved — ~27 active in DB (2026-12-05)** |
| Q22 | ~~Returns/cases~~ | **Resolved — leave to eBay notifications** |
| Q23 | ~~Best Offer~~ | **Resolved — automate later OK** |
| Q24 | ~~Photos~~ | **Resolved — vendor baseline → AI improve; no owner photos** |
| Q25 | ~~Pulse cadence~~ | **Resolved — only when actionable** |
| Q26 | ~~Creative tool~~ | **Resolved — Higgsfield lean; open to better** |
| Q27 | ~~Copy + learning~~ | **Resolved — rewrite+log; design learning loop** |
| Q28 | ~~Bundles~~ | **Resolved — Brain may act on its own (rules apply)** |
| Q29 | ~~Ads~~ | **Resolved — any/% incl 0; never negative-profit sales** |
| Q30 | ~~Do-not-list~~ | **Resolved — honor flag; coins+TJ bag never relist** |
| Q31 | ~~Pulse timing~~ | **Resolved — anytime trigger** |
| Q32 | ~~v1 notify~~ | **Resolved — email until Brain page; then PWA** |
| Q33 | ~~Learning design~~ | **Resolved 2026-12-05 — one lever at a time; windows by change type (locks + AUTONOMY)** |
| Q34 | ~~Buyer-reply notify~~ | **Resolved — notify to approve** |
| Q35 | ~~Expenses / mileage~~ | **Parked (owner OK 2026-12-05) — separate expenses plan**; FUTURE notes; not Pulse-blocking |
| Q36 | ~~Other bans~~ | **Resolved — none beyond current do-not-list for now** |
| Q37 | ~~New bundle push~~ | **Resolved — may push eBay when math clears** (respect do-not-list) |
| Q38 | ~~Higgsfield gate~~ | **Resolved — wait for ~$200/mo profit** |
| Q39 | ~~Email cap~~ | **Resolved — no max** |
| Q40 | ~~Expenses plan home~~ | **Resolved — separate plan** |
| Q41 | ~~Bank~~ | **Resolved — Plaid OK; check Grok connectors at build** |
| Q42 | ~~Supplies~~ | **Resolved — report / receipt photo** |
| Q43 | ~~Inconclusive~~ | **Resolved — keep + tag; revert only on clear harm** |
| Q44 | ~~Catalog / channels~~ | **Resolved — all platforms default; site-only for backorder + policy blocks** |
| Q45 | ~~SMS~~ | **Resolved — existing Twilio; fund later; Brain may use** |
| Q46 | ~~Reviews/coupons~~ | **Resolved — include in later optimization** |
| Q47 | ~~Solo~~ | **Resolved — solo-shaped for now** |
| Q48 | ~~Channels~~ | **Resolved — API-only; no Etsy; no in-person; TikTok Shop TBD** |
| Q49 | ~~Voice~~ | **Resolved — chill + named Brain roles** |
| Q50 | ~~Fear~~ | **Resolved — ban/strike #1** |
| Q51 | ~~Backorder flag~~ | **Resolved — system shows backorder at 0 stock** |
| Q52 | ~~Names~~ | **Resolved — Smojo = CEO; propose rest later** |
| Q53 | ~~Holiday lead~~ | **Resolved — ~5 weeks soft** |
| Q54 | ~~TikTok~~ | **Resolved — ignore until after eBay+Amazon** |
| Q55 | ~~Policy sniff~~ | **Resolved — when ToS-relevant; not every tweak** |
| Q56 | ~~Customer PII for drafts~~ | **Resolved 2026-12-05 — full order details OK when needed** (matches lock) |
| Q57 | ~~Research scrape~~ | **Parked (owner OK 2026-12-05) — prefer low-ban-risk; scrape policy TBD before default use** |
| Q58 | ~~Fire sale~~ | **Resolved — alone if it makes money sense** |
| Q59 | ~~Smojo role~~ | **Resolved — CEO bot over all departments** |
| Q60 | ~~Storage~~ | **Resolved — no hard max if data backs it** |
| Q61 | ~~Bad reviews~~ | **Resolved — don’t restock; fix supplier if quality** |
| Q62 | ~~Gift bias~~ | **Resolved — OK in season** |
| Q63 | ~~Policy freeze~~ | **Resolved — fix issue; no blanket freeze** |
| Q64 | ~~SMS now~~ | **Resolved — deprioritize spend** |
| Q65 | ~~Weekly note~~ | **Resolved — yes, short weekly state** |
| Q66 | ~~Depts + per-platform~~ | **Resolved — shared depts + policy packs; see ORG.md** |
| Q67 | ~~Weekly note home~~ | **Resolved — wait for Brain page** |
| Q68 | ~~Supplier hunt~~ | **Resolved — ping + optional manual button** |
| Q69 | ~~FX~~ | **Resolved — ignore** |
| Q70 | ~~Quiet hours~~ | **Resolved — anytime OK** |
| Q71 | ~~Plan~~ | **Resolved — Super ~$100; weekly pool 15× Plus** |
| Q72 | ~~Advisor~~ | **Resolved — weekly** |
| Q73 | ~~Support drafts~~ | **Resolved — every message** |
| Q74 | ~~Smojo UI~~ | **Resolved — Brain page primary later** |
| Q75 | ~~Never-auto~~ | **Resolved — none for now** |
| Q76 | ~~Crew name~~ | **Resolved — KK Crew** |
| Q77 | ~~Usage snapshot~~ | **Resolved — ~6% week; quiet lately; headroom OK** |
| Q78 | ~~Auto top-up~~ | **Resolved — wait for reset** |
| Q79 | ~~Interview close~~ | **Resolved — done; phases next** |
| Q80 | ~~Pulse email from~~ | **Resolved — Gmail v1 OK** |
| Q81 | ~~30d success~~ | **Resolved — profit / solid plans / growth** |
| Q82 | ~~Docs home~~ | **Resolved — docs/plans/brain until Brain page** |

## Parallel chats

```text
OK:   Same Parallel letter, Depends met, different primary files (up to 3 chats)
NOT:  solo + anything; shared-file edits; fourth chat; chaining phases
```

See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## How to execute

1. This chat/pass expands [`PHASES.md`](PHASES.md) + [`PROMPTS.md`](PROMPTS.md) (planning).
2. Roadmap row points here; promote Active on phase 1.
3. `Do KK brain/foundation phase N` — docs-only phases; one phase per chat (max three when Parallel allows).
4. Mark Done only when Exit is true; then stop.
5. Close phase marks plan + top + domain indexes Done and points at the follow-on Pulse plan.
