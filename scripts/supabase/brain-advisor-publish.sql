-- brain/18-advisor phase 7: one is_test advisor digest + decision + bell (idempotent per week).
-- No DELETE, no settings/gate change, no marketplace call.
with d as (
  insert into public.brain_decisions (actor, lever, status, usage_class, is_test, proposal, rationale, metrics_before, dedupe_key)
  select 'smojo', 'advisor', 'proposed', 'heavy', true,
    'Weekly advisor digest for week of 2026-12-07: 7 suggestions (process, tools, gate raises, usage, worked/failed). See brain_advisor_digests.',
    'Weekly advisor digest (plan 18 phase 7 test publish). Suggestions only.',
    $m${"usage_week_pct":26.2,"decisions_total":71,"score_movers":1,"experiments_closed":6,"experiments_open":4,"profit_cents_30d":1118,"orders_counted":9}$m$::jsonb,
    'test:advisor:decision:2026-12-07'
  where not exists (select 1 from public.brain_advisor_digests where week_start = date '2026-12-07')
  returning id
), n as (
  insert into public.brain_notifications (dedupe_key, theme, severity, title, detail, payload, created_for_date, decision_id)
  select 'test:advisor:2026-12-07', 'advisor', 'info',
    'Advisor digest: week of 2026-12-07 (test)',
    'Profit 30d $11.18, no gate cleared; 34 proposed decisions to sweep; KK-0067 score +21.39.',
    $j${"is_test":true,"week_start":"2026-12-07","source":"plan 18 phase 7"}$j$::jsonb,
    date '2026-12-09', d.id
  from d
  on conflict (dedupe_key) do nothing
  returning id
)
insert into public.brain_advisor_digests (week_start, body, suggestions, usage_class, status, notification_id)
select date '2026-12-07', $b$KK Brain Advisor digest - week of 2026-12-07 (test publish, plan 18 phase 7). Suggestions only; the owner decides.

PROCESS
- 34 decisions are still proposed and 12 approved but not acted (71 total in 7 days). Do a weekly sweep: approve, dismiss, or let them expire so the queue stays readable.
- Relist is 30 of 71 decisions. Keep that lever's do-not-list skip on, and batch relist approvals instead of one at a time.
- 6 experiments closed with no outcome recorded (keep/revert/inconclusive). Make closeout always write an outcome so "what worked" has data.

TOOLS
- No new tools or spend this week. Higgsfield, Apify, Twilio and Plaid stay on their own budgets.

GATE RAISES (sentences only, nothing written to settings)
- Trailing 30-day Orders-page profit is $11.18 across 9 counted orders (0 pending).
- Grok / Brain gate ($100) is not cleared: $88.82 to go.
- Amazon API gate ($150) is not cleared: $138.82 to go.
- Creative gate ($200) is not cleared: $188.82 to go.
- Suggest holding all gated spend until profit clears $100.

USAGE AND COST
- Weekly usage 26.2% (entered 2026-12-08), well under the 70% heavy limit; most of the pool went to Brain plan phases.

WHAT WORKED / WHAT FAILED
- KK-0067 (elephant coin) score rose +21.39 to 58.21 on eBay. Consider it for a bundle or promo proposal.
- 0 failed decisions, 0 experiments with harm.
- 2 decisions ended inconclusive; 16 dismissed.$b$, $s$[{"section":"process","text":"Weekly sweep of 34 proposed + 12 approved-not-acted decisions."},{"section":"process","text":"Batch relist approvals (30 of 71 decisions); keep do-not-list skip."},{"section":"process","text":"Experiment closeout must record an outcome (6 closed with none)."},{"section":"tools","text":"No new tools or spend this week."},{"section":"gate_raises","text":"Trailing 30d profit $11.18; no gate cleared (Grok/Brain gap $88.82, Amazon API $138.82, Creative $188.82). Hold gated spend."},{"section":"usage","text":"Usage 26.2% weekly, under the 70% heavy limit."},{"section":"worked_failed","text":"KK-0067 score +21.39 to 58.21 (eBay); 0 failed decisions; 0 harm."}]$s$::jsonb, 'heavy', 'published', n.id
from n
on conflict (week_start) do nothing;
