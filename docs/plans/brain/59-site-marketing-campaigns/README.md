# KK Brain — KK site marketing campaigns

**Goal:** Give the Brain (later the marketing department) a way to plan, run and measure **campaigns** on karrykraze.com: a set of tactics with a goal and a date window, such as a fire sale, an SMS blast to consented numbers, or a homepage banner or coupon. The Brain measures lift in site sales and traffic against a baseline, and every customer send needs Justin's explicit go.

**Done when:** a campaign record exists (goal, window, tactics, baseline, status) and plan 58 fire sales can carry its `campaign_id`; the SMS consent gaps below are closed or recorded; lift in site orders, revenue and traffic is measured against a same-length baseline; no customer SMS or email goes out without Justin's explicit go for that campaign; campaigns show on the plan 56 Activity tab in plain English; `EVIDENCE.md` records proofs; indexes Done.

**Status:** Backlog (Not started) — drafted 2026-12-14; promote when Justin says go

**Auto-chain:** off

**Gated phases:** 4 (any customer SMS/email send), 6 (push + close)

**Auto-run-gated:** off

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · promo source / fire sales [`../58-autonomous-revive-qty-promos/`](../58-autonomous-revive-qty-promos/) · site POD [`../17-site-pod/`](../17-site-pod/) · Activity [`../56-brain-activity-log/`](../56-brain-activity-log/) · SMS roadmap [`../../../sms/sms-system-roadmap.md`](../../../sms/sms-system-roadmap.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why (owner 2026-12-14)

Justin wants the KK site to run autonomously with data-backed choices, and later a marketing department that runs campaigns. Campaigns need one record, consent-safe sends, and a lift measurement.

## SMS consent audit (read-only, 2026-12-14, counts only)

| Item | Finding |
|---|---|
| Signup page | `pages/sms-signup.html` + `js/pages/sms-signup/*` (consent checkbox `#consent`), posts to `sms-subscribe`. |
| Consent store | `customer_contacts` (`sms_consent`, `status`, `opted_in_at`, `opted_out_at`, `source`, `timezone`); audit log `sms_consent_logs` (`consent_type`, `consent_text`, `source`, `page_url`, time). |
| Counts | 81 contacts: **74 active with `sms_consent = true`** (all with `opted_in_at`), **7 unsubscribed** (all with `opted_out_at`). Sources: 80 `landing_page_coupon`, 1 `coupon_upgrade`. Last signup 2026-09-16. |
| Consent log | 85 `opt_in`, 7 `opt_out`. Every active consented contact has an opt-in log row. |
| Wording | Current page: "I agree to receive marketing text messages from Karry Kraze at this number. Message & data rates may apply. Reply STOP to opt out." Older logged wording varies (5 versions); 1 opt-in log does not say "marketing". |
| STOP | `twilio-webhook` handles STOP / STOPALL / UNSUBSCRIBE / CANCEL / END / QUIT: sets `unsubscribed`, `opted_out_at`, logs `opt_out`. `send-sms` refuses when status is not active or `sms_consent` is false. Twilio error 21610 opt-outs were backfilled. |
| Provider | Twilio, toll-free +1 888 number; `docs/sms/sms-system-roadmap.md` says A2P 10DLC registered (not verified with Twilio in this draft). |
| Quiet hours | `send-sms` blocks marketing SMS 9 PM – 9 AM ET; frequency caps. |
| Last SMS | 2026-11-14 (transactional). `sms_queue` empty. |

## Gaps to close (phases)

1. Consent wording drift: 5 logged versions; 1 opt-in without "marketing". Lock one wording with "recurring automated marketing texts", "consent is not a condition of purchase", STOP/HELP.
2. No START / re-subscribe handling recorded in `twilio-webhook` (only STOP words).
3. A2P 10DLC / toll-free verification status is only documented, not verified.
4. Quiet hours use ET for everyone; `customer_contacts.timezone` exists but is not used.
5. No campaign record linking fire sales, SMS, banners and coupons, and no lift measurement.
6. No per-campaign owner approval record for customer sends.

## Rules

- No customer SMS or email goes out without Justin's explicit go for each campaign. Phases that send to customers are always gated on him.
- Only active contacts with `sms_consent = true` and an opt-in log; never unsubscribed.
- Never print phone numbers; counts only.
- No spend; never print `bots.json` or `.env`.

## Not this plan

- Changing eBay promotions (plan 58 owns multi-buy and fire-sale automation).
- Buying SMS credits or registering new numbers.

## Phase 1 findings

Empty until promote.