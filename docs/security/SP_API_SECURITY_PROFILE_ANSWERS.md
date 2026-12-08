# SP-API Solution Provider Profile — Security Answers

Case: `21050304951`  
Portal: https://solutionproviderportal.amazon.com/developer/register  
Deadline: respond within **5 calendar days** of Amazon’s request  
Do not reply by email — use Seller Central / SPP Contact Us.

**Limit:** each profile answer must be **≤ 500 characters**.

Related Amazon guidance:

- [Key security controls — Asset Management](https://developer-docs.amazon.com/sp-api/docs/guidance-to-address-key-security-controls-in-sp-api-integration#asset-management)
- [Logging and monitoring](https://developer-docs.amazon.com/sp-api/docs/protecting-amazon-spapi-applications-logging-and-monitoring)

## Operating model these answers assume

- [x] Owner-operated Karry Kraze SP-API integration
- [x] Credentials in Supabase Vault / server-side edge functions (not on phones or USB)
- [x] Admin access via unique accounts + MFA; least privilege; RLS on PII tables
- [x] Amazon buyer PII not stored on personal devices
- [x] Log review at least bi-weekly; security log retention ≥ 12 months where platform allows
- [x] IMPOC = Karry Kraze owner (Justin); Amazon notice to `security@amazon.com` within 24 hours

---

## Asset Management 2.3 (paste into profile)

**451 / 500 characters.** Covers: download monitoring + personal-device alerts.

```
Amazon data stays on approved MFA-managed workstations in our secured cloud (Supabase); personal devices, phones, and USB are banned. We monitor Amazon downloads/exports via app, DB, and cloud audit logs plus endpoint controls that block/alert on USB and unsanctioned transfers. Large or off-hours exports are security events. IMPOC is emailed on alerts; confirmed personal-device access is investigated and reported to security@amazon.com within 24h.
```

---

## Logging and Monitoring 2.6 (paste into profile)

**471 / 500 characters.** Covers: logging, monitoring, investigation + access control.

```
We log SP-API calls, auth, admin/DB access, and config changes (time, identity, action, result; no buyer PII unless required). Logs kept 12+ months. Access control: least-privilege MFA admins only; secrets in encrypted vault; log access limited to IMPOC/approved operators; quarterly reviews; revoke within 24h on exit. We monitor failed logins, abnormal API volume, privilege changes; bi-weekly log review. IMPOC investigates and notifies security@amazon.com within 24h.
```

---

## Submission checklist

- [ ] Open https://solutionproviderportal.amazon.com/developer/register
- [ ] Edit **Asset Management 2.3** — paste the block above
- [ ] Edit **Logging and Monitoring 2.6** — paste the block above
- [ ] Save / submit the profile
- [ ] Update case `21050304951` via Contact Us (not email):
  - Seller Central: https://sellercentral.amazon.com/cu/case-dashboard/view-case?caseID=21050304951
  - Solution Provider Portal: https://solutionproviderportal.amazon.com/cu/case-dashboard/view-case?caseID=21050304951
- [ ] Keep a copy of the submitted text (this file)

### Suggested case reply

```
Updated Solution Provider Profile for Asset Management 2.3 and Logging and Monitoring 2.6 to cover Amazon data download monitoring, personal-device access alerts to the IMPOC, and access controls for Amazon systems/logs. Please continue case 21050304951.
```

---

## Optional hardening (if Amazon rejects again)

- [ ] Managed PC only: BitLocker/FileVault + disable USB storage write
- [ ] Confirm cloud audit log retention ≥ 12 months
- [ ] One-page incident response note with named IMPOC
- [ ] Bi-weekly calendar reminder to review admin/auth/API logs
- [ ] If a specific MDM/AV/DLP product is in use, name it in Asset Management 2.3
