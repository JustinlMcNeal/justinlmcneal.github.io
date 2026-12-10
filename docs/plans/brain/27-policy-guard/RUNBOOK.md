# Policy guard — ops runbook

**Plan:** [27-policy-guard](README.md) · **Phase:** 15 · **Written:** 2026-12-10 (Smojo)

## Summary

What Justin does when a policy notice lands, what the guard's block and warn mean, how the kill switch differs, and where the official read result lives. Everything here works from the phone.

## Paste a policy notice on the phone

- [ ] Open the admin Brain page (`pages/admin/brain.html`) and sign in as admin.
- [ ] Scroll to the **Policy notice** card (anchor `#policy`).
- [ ] Paste the notice text from eBay, Amazon, or the site. Leave out buyer names and addresses.
- [ ] Pick the channel (`ebay`, `amazon`, `site`, `tiktok`, or `any`). Add the SKU and the source link if you have them.
- [ ] Tick **This is a test** only for a practice paste. Test rows get a `test:` dedupe key and `is_test` true.
- [ ] Tap submit once. The form calls `brain-safe-act` mode `policy_paste` with your admin login. It never calls eBay.
- [ ] Check the bell. One `policy_warning` bell (severity `action`) and one proposed decision (lever `policy`) appear. Proof: [EVIDENCE.md](EVIDENCE.md) phase 12.

The paste is a note to the Brain. It does not edit, end, or relist a listing. Fix the listing yourself or ask Smojo for a proposal.

## Block vs warn

| Result | What happens | What you do |
|---|---|---|
| **Block** | That one SKU's act is refused. Other SKUs and other acts keep running. In pulse `store`, a blocked SKU's bell is dropped. | Fix the SKU (title, text, category) or, if the rule is wrong, disable that rule row. |
| **Warn** | The act goes ahead. The decision gets `policy_flags` and one `policy_warning` bell. | Read the bell's proposal and fix the SKU when you can. |
| **Fail closed** | A rules-table error, or `ebay_do_not_list` being anything but exact `false`, refuses the write. | Check the product row. Do-not-list SKUs stay off eBay ([DO-NOT-LIST](../01-foundation/DO-NOT-LIST.md)). |
| **Protective exempt** | `ebay_qty_lower` and `ebay_qty_undo` are never refused. A block becomes a warn. | Nothing. Oversell fixes always go through. |

Rules live in table `brain_policy_rules` (severity `block` or `warn`). The only built-in check is `ebay_do_not_list`. The guard ignores away mode.

## The kill switch is separate

- `acts_enabled` in `brain_settings` is the global kill switch. It stops every Brain act.
- The guard, `policy_paste`, and `policy_ingest` never change it. A block or warn stops one SKU at most.
- Flip the kill switch only when you want everything stopped. A policy warning alone is not a reason.

## Where the ingest result lives

- Mode `policy_ingest` on `brain-ebay-pulse` is not on a cron. It runs only when someone invokes it.
- A run writes one proposed decision (lever `policy`) in `brain_decisions` and one `policy_warning` bell in `brain_notifications`.
- The first run's result is in [EVIDENCE.md](EVIDENCE.md) phase 13. The read rules are in [INGEST.md](INGEST.md).
- The compliance GET (`listing_violation_summary`) was decommissioned by eBay on 2026-03-30. It is recorded as skipped. Check listing violations by hand in Seller Hub > Performance.
- `seller_standards_profile` returned a 403 scope error. That is the recorded result. Scopes are not added by this plan.

## Find a noisy rule (read-only)

Top policy rules by hits in the last 30 days, from `policy_flags` on decisions. Test rows are skipped. A `builtin:` id (for example `builtin:guard_error`) has no table row.

Save as a `.sql` file and run `node scripts/supabase/brain-exec-sql.mjs --file <path>`. Checked 2026-12-10: runs, 0 rows.

```sql
-- Top policy rules by hits, last 30 days (read-only)
WITH hits AS (
  SELECT DISTINCT d.id, d.ts, x.rule_id
  FROM public.brain_decisions d
  CROSS JOIN LATERAL (
    SELECT jsonb_array_elements_text(
             CASE WHEN jsonb_typeof(d.policy_flags->'rule_ids') = 'array'
                  THEN d.policy_flags->'rule_ids' ELSE '[]'::jsonb END) AS rule_id
    UNION
    SELECT e->>'rule_id'
    FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(d.policy_flags->'warns') = 'array'
                THEN d.policy_flags->'warns' ELSE '[]'::jsonb END) e
    UNION
    SELECT e->>'rule_id'
    FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(d.policy_flags->'blocks') = 'array'
                THEN d.policy_flags->'blocks' ELSE '[]'::jsonb END) e
  ) x
  WHERE d.ts >= now() - interval '30 days'
    AND NOT d.is_test
    AND x.rule_id IS NOT NULL
)
SELECT h.rule_id,
       r.channel,
       r.kind,
       r.severity,
       r.enabled,
       left(r.pattern, 60) AS pattern,
       count(*)            AS hits,
       max(h.ts)           AS last_hit
FROM hits h
LEFT JOIN public.brain_policy_rules r ON r.id::text = h.rule_id
GROUP BY h.rule_id, r.channel, r.kind, r.severity, r.enabled, r.pattern
ORDER BY hits DESC, last_hit DESC
LIMIT 20;
```

## Disable one rule (your call)

If one rule blocks good sales, turn off that one row. Do not disable every rule.

```sql
UPDATE public.brain_policy_rules
SET enabled = false, updated_at = now()
WHERE id = '<rule_id from the query above>';
```

Set `enabled = true` to turn it back on.

## Verification Steps

- [x] Hit query runs read-only via `brain-exec-sql.mjs` (2026-12-10, 0 rows).
- [x] Linked from [README](README.md).
- [x] No deploy, no rule disabled, no eBay call in this phase.
