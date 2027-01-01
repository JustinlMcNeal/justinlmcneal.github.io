/**
 * KK Brain policy guard (brain/27-policy-guard phase 5).
 * One check before any Brain marketplace write or draft.
 * - Rules are data in public.brain_policy_rules (no pattern list here).
 * - Built-in check: products.ebay_do_not_list via this module's own query.
 *   Error, missing row, null, or true refuses. Only exact false passes.
 * - Rules-table read error refuses (fail closed). Zero rule rows still run the column check.
 * - block refuses that SKU only; warn returns a propose string. Never sets acts_enabled.
 * Pure module: no imports, no Deno, no network beyond the passed Supabase client.
 * Protective qty-lower exemption is applied by the caller (brain-safe-act, phase 6).
 */

export type PolicySeverity = "block" | "warn";

export interface PolicyHit {
  rule_id: string;
  kind: string;
  severity: PolicySeverity;
  channel: string;
  match: string | null;
  propose: string;
  source_url?: string | null;
}

export interface BrainPolicyResult {
  allowed: boolean;
  blocks: PolicyHit[];
  warns: PolicyHit[];
  refusal: string | null;
}

export interface CheckBrainPolicyInput {
  // deno-lint-ignore no-explicit-any
  sb: any;
  channel: string;
  productId?: string | null;
  text?: string | null;
}

interface PolicyRuleRow {
  id: string;
  channel: string;
  kind: string;
  severity: string;
  pattern: string;
  source_url?: string | null;
  note?: string | null;
}

/** Channels where products.ebay_do_not_list gates the write. */
export const DO_NOT_LIST_CHANNELS = ["ebay", "any"];

export const BUILTIN_DO_NOT_LIST_RULE = "builtin:ebay_do_not_list";
export const BUILTIN_RULES_READ_RULE = "builtin:rules_read";

/** Convert a Postgres ARE pattern (\m \M word bounds) to a JS RegExp (case-insensitive). */
export function toJsRegex(pattern: string): RegExp | null {
  try {
    const src = String(pattern ?? "").replace(/\\m/g, "\\b").replace(/\\M/g, "\\b");
    if (!src) return null;
    return new RegExp(src, "i");
  } catch {
    return null;
  }
}

/** Pure: match enabled rule rows against text for one channel. */
export function evaluateRules(
  rules: PolicyRuleRow[],
  channel: string,
  text: string | null | undefined,
): { blocks: PolicyHit[]; warns: PolicyHit[] } {
  const blocks: PolicyHit[] = [];
  const warns: PolicyHit[] = [];
  const body = String(text ?? "");
  const ch = String(channel || "").toLowerCase();
  for (const r of rules || []) {
    const rc = String(r.channel || "any").toLowerCase();
    if (rc !== "any" && rc !== ch) continue;
    const re = toJsRegex(r.pattern);
    if (!re) {
      warns.push({
        rule_id: String(r.id), kind: String(r.kind), severity: "warn", channel: rc, match: null,
        propose: "Rule " + r.id + " has an invalid pattern; fix or disable it in brain_policy_rules.",
        source_url: r.source_url ?? null,
      });
      continue;
    }
    if (!body) continue;
    const m = body.match(re);
    if (!m) continue;
    const sev: PolicySeverity = r.severity === "block" ? "block" : "warn";
    const hit: PolicyHit = {
      rule_id: String(r.id), kind: String(r.kind), severity: sev, channel: rc, match: m[0],
      propose: (sev === "block" ? "Remove or reword \"" : "Review \"") + m[0] + "\" (" + r.kind + ")" +
        (r.note ? ": " + r.note : "") + (sev === "block" ? " This SKU is refused until fixed." : ""),
      source_url: r.source_url ?? null,
    };
    (sev === "block" ? blocks : warns).push(hit);
  }
  return { blocks, warns };
}

function builtinBlock(ruleId: string, kind: string, channel: string, propose: string): PolicyHit {
  return { rule_id: ruleId, kind, severity: "block", channel, match: null, propose, source_url: null };
}

/** Main guard. Plans 28, 29, and 30 call this one name. */
export async function checkBrainPolicy(input: CheckBrainPolicyInput): Promise<BrainPolicyResult> {
  const sb = input?.sb;
  const channel = String(input?.channel || "").toLowerCase();
  const productId = String(input?.productId ?? "").trim();
  const blocks: PolicyHit[] = [];
  const warns: PolicyHit[] = [];

  // 1) Built-in do-not-list column check (own query; never the fail-open helper).
  if (DO_NOT_LIST_CHANNELS.includes(channel)) {
    if (!productId) {
      blocks.push(builtinBlock(BUILTIN_DO_NOT_LIST_RULE, "ebay_do_not_list", channel,
        "No product id; cannot confirm ebay_do_not_list is false. Refused."));
    } else {
      try {
        const { data, error } = await sb.from("products").select("id, ebay_do_not_list")
          .eq("id", productId).maybeSingle();
        if (error) {
          blocks.push(builtinBlock(BUILTIN_DO_NOT_LIST_RULE, "ebay_do_not_list", channel,
            "Do-not-list lookup failed; refused (fail closed)."));
        } else if (!data) {
          blocks.push(builtinBlock(BUILTIN_DO_NOT_LIST_RULE, "ebay_do_not_list", channel,
            "Product not found; refused."));
        } else if (data.ebay_do_not_list !== false) {
          blocks.push(builtinBlock(BUILTIN_DO_NOT_LIST_RULE, "ebay_do_not_list", channel,
            data.ebay_do_not_list === true
              ? "Product is on the eBay do-not-list; never list or optimize it on eBay."
              : "ebay_do_not_list is not set to false; refused until it is."));
        }
      } catch {
        blocks.push(builtinBlock(BUILTIN_DO_NOT_LIST_RULE, "ebay_do_not_list", channel,
          "Do-not-list lookup threw; refused (fail closed)."));
      }
    }
  }

  // All-marketplace block. The KK website itself remains allowed.
  if (channel !== "site" && productId) {
    try {
      const { data, error } = await sb.from("products").select("id, marketplace_do_not_list")
        .eq("id", productId).maybeSingle();
      if (error) {
        blocks.push(builtinBlock("builtin:marketplace_do_not_list", "marketplace_do_not_list", channel,
          "Could not verify marketplace_do_not_list; refused (fail closed)."));
      } else if (data?.marketplace_do_not_list === true) {
        blocks.push(builtinBlock("builtin:marketplace_do_not_list", "marketplace_do_not_list", channel,
          "Product is blocked from all marketplaces."));
      }
    } catch {
      blocks.push(builtinBlock("builtin:marketplace_do_not_list", "marketplace_do_not_list", channel,
        "Could not verify marketplace_do_not_list; refused (fail closed)."));
    }
  }

  // 2) Rules table (data). Read error refuses.
  let rules: PolicyRuleRow[] = [];
  try {
    const { data, error } = await sb.from("brain_policy_rules")
      .select("id, channel, kind, severity, pattern, source_url, note")
      .eq("enabled", true);
    if (error) {
      blocks.push(builtinBlock(BUILTIN_RULES_READ_RULE, "rules_read", channel,
        "Policy rules read failed; refused (fail closed)."));
    } else {
      rules = Array.isArray(data) ? data : [];
    }
  } catch {
    blocks.push(builtinBlock(BUILTIN_RULES_READ_RULE, "rules_read", channel,
      "Policy rules read threw; refused (fail closed)."));
  }
  const ev = evaluateRules(rules, channel, input?.text);
  blocks.push(...ev.blocks);
  warns.push(...ev.warns);

  const allowed = blocks.length === 0;
  return {
    allowed,
    blocks,
    warns,
    refusal: allowed ? null : blocks.map((b) => b.propose).join(" "),
  };
}


// ---------------------------------------------------------------------------
// brain/27-policy-guard phase 6: caller helpers for brain-safe-act (pure, no imports).

export const POLICY_WARNING_THEME = "policy_warning";
export const POLICY_LEVER = "policy";
export const POLICY_ACTOR = "brain-policy";
export const POLICY_PASTE_MODE = "policy_paste";
export const POLICY_PASTE_MAX_CHARS = 4000;

/** Lower-only, protective acts. A lookup error or a block never refuses these; it only becomes a warn. */
export const POLICY_EXEMPT_ACT_TYPES: readonly string[] = Object.freeze(["ebay_qty_lower", "ebay_qty_undo"]);

export function isPolicyExemptActType(actType: string | null | undefined): boolean {
  return POLICY_EXEMPT_ACT_TYPES.includes(String(actType ?? ""));
}

export interface GuardedPolicyResult extends BrainPolicyResult {
  exempt: boolean;
}

/** Exempt act types: blocks turn into warns, allowed is always true. Others pass through unchanged. */
export function applyPolicyExemption(result: BrainPolicyResult, actType: string | null | undefined): GuardedPolicyResult {
  if (!isPolicyExemptActType(actType)) return { ...result, exempt: false };
  const demoted: PolicyHit[] = (result.blocks || []).map((b) => ({
    ...b,
    severity: "warn" as PolicySeverity,
    propose: "Lower-only act still allowed (protective). " + b.propose,
  }));
  return { allowed: true, blocks: [], warns: [...(result.warns || []), ...demoted], refusal: null, exempt: true };
}

/** Merge several per-product results (bundle members). Any block refuses the act. */
export function mergePolicyResults(results: GuardedPolicyResult[]): GuardedPolicyResult {
  const blocks: PolicyHit[] = [];
  const warns: PolicyHit[] = [];
  let exempt = results.length > 0;
  for (const r of results) {
    blocks.push(...(r.blocks || []));
    warns.push(...(r.warns || []));
    if (!r.exempt) exempt = false;
  }
  const allowed = blocks.length === 0;
  return { allowed, blocks, warns, refusal: allowed ? null : blocks.map((b) => b.propose).join(" "), exempt };
}

/** Small stable hash (FNV-1a, hex) for idempotent dedupe keys. */
export function policyHash(input: string): string {
  let h = 0x811c9dc5;
  const s = String(input ?? "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export interface PolicyBellRow {
  dedupe_key: string;
  theme: string;
  severity: string;
  sku: string | null;
  title: string;
  detail: string;
  propose: string;
  payload: Record<string, unknown>;
  created_for_date: string;
}

export interface PolicyDecisionRow {
  actor: string;
  lever: string;
  usage_class: "light";
  status: "proposed";
  sku: string | null;
  platform: string | null;
  proposal: string;
  rationale: string;
  policy_flags: Record<string, unknown>;
  dedupe_key: string;
  is_test: boolean;
}

export interface PolicyWarnInput {
  mode: string;
  actType: string;
  channel: string;
  productIds: string[];
  sku?: string | null;
  warns: PolicyHit[];
  etDate: string;
  isTest?: boolean;
}

/** One policy_warning bell + one proposed decision (lever policy) for a warn. Null when there is nothing to warn. */
export function buildPolicyWarnRows(input: PolicyWarnInput): { bell: PolicyBellRow; decision: PolicyDecisionRow } | null {
  const warns = Array.isArray(input?.warns) ? input.warns : [];
  if (!warns.length) return null;
  const isTest = input.isTest === true;
  const ids = [...new Set((input.productIds || []).map((x) => String(x)))].sort();
  const ruleIds = [...new Set(warns.map((w) => w.rule_id))].sort();
  const key = (isTest ? "test:" : "") + input.etDate + ":policy-warn-" +
    policyHash([input.channel, input.actType, ids.join(","), ruleIds.join(",")].join("|"));
  const sku = input.sku ? String(input.sku) : null;
  const title = "Policy warning" + (sku ? " on " + sku : "") + " (" + input.actType + ")";
  const propose = warns.map((w) => w.propose).join(" ");
  const detail = warns.length + " policy " + (warns.length === 1 ? "hit" : "hits") + ": " +
    ruleIds.join(", ") + ". Act was not frozen; fix this SKU or disable the rule.";
  const flags = {
    source: "brain-safe-act",
    mode: input.mode,
    act_type: input.actType,
    channel: input.channel,
    product_ids: ids,
    rule_ids: ruleIds,
    warns: warns.map((w) => ({ rule_id: w.rule_id, kind: w.kind, match: w.match, propose: w.propose })),
    exempt: isPolicyExemptActType(input.actType),
  };
  return {
    bell: {
      dedupe_key: key,
      theme: POLICY_WARNING_THEME,
      severity: "action",
      sku,
      title,
      detail,
      propose,
      payload: { ...flags, is_test: isTest },
      created_for_date: input.etDate,
    },
    decision: {
      actor: POLICY_ACTOR,
      lever: POLICY_LEVER,
      usage_class: "light",
      status: "proposed",
      sku,
      platform: input.channel || null,
      proposal: propose,
      rationale: detail,
      policy_flags: flags,
      dedupe_key: key,
      is_test: isTest,
    },
  };
}

export type PolicyPastePlan =
  | { ok: false; code: string; reason: string }
  | { ok: true; bell: PolicyBellRow; decision: PolicyDecisionRow; dedupeKey: string };

/** policy_paste: Justin pastes an eBay/Amazon policy notice. One proposed decision (lever policy) + one bell. */
export function planPolicyPaste(input: { body: unknown; etDate: string }): PolicyPastePlan {
  // deno-lint-ignore no-explicit-any
  const b: any = input?.body && typeof input.body === "object" ? input.body : {};
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text) return { ok: false, code: "paste_text_required", reason: "Paste the policy notice text first." };
  if (text.length > POLICY_PASTE_MAX_CHARS) {
    return { ok: false, code: "paste_too_long", reason: "Paste is over " + POLICY_PASTE_MAX_CHARS + " characters; trim it." };
  }
  const channelRaw = typeof b.channel === "string" ? b.channel.trim().toLowerCase() : "ebay";
  const channel = ["ebay", "amazon", "site", "tiktok", "any"].includes(channelRaw) ? channelRaw : "";
  if (!channel) return { ok: false, code: "invalid_channel", reason: "channel must be ebay, amazon, site, tiktok or any." };
  const sku = typeof b.sku === "string" && b.sku.trim() ? b.sku.trim().slice(0, 64) : null;
  const sourceUrl = typeof b.source_url === "string" && /^https?:\/\//i.test(b.source_url.trim()) ? b.source_url.trim().slice(0, 500) : null;
  const isTest = b.is_test === true;
  const key = (isTest ? "test:" : "") + input.etDate + ":policy-paste-" + policyHash(channel + "|" + (sku ?? "") + "|" + text);
  const excerpt = text.length > 280 ? text.slice(0, 277) + "..." : text;
  const title = "Policy notice pasted" + (sku ? " for " + sku : "") + " (" + channel + ")";
  const propose = "Read the notice, then fix the SKU or add a brain_policy_rules row. No act is frozen.";
  const flags = { source: POLICY_PASTE_MODE, channel, sku, source_url: sourceUrl, text_excerpt: excerpt, text_len: text.length };
  return {
    ok: true,
    dedupeKey: key,
    bell: {
      dedupe_key: key,
      theme: POLICY_WARNING_THEME,
      severity: "action",
      sku,
      title,
      detail: excerpt,
      propose,
      payload: { ...flags, text, is_test: isTest },
      created_for_date: input.etDate,
    },
    decision: {
      actor: POLICY_ACTOR,
      lever: POLICY_LEVER,
      usage_class: "light",
      status: "proposed",
      sku,
      platform: channel,
      proposal: propose,
      rationale: "Pasted policy notice: " + excerpt,
      policy_flags: flags,
      dedupe_key: key,
      is_test: isTest,
    },
  };
}


// ---------------------------------------------------------------------------
// brain/27-policy-guard phase 7: pulse store insert filter helpers (pure, no imports).
// brain-ebay-pulse runs checkBrainPolicy per SKU before mode "store" inserts, then calls
// planPulsePolicyFilter: blocked SKUs are dropped, warns become ONE policy_warning bell.

export const PULSE_POLICY_SOURCE = "brain-ebay-pulse";

/** Protective stock bells (oversell / restock). A block or lookup error never drops these; it only warns. */
export const PULSE_PROTECTIVE_THEMES: readonly string[] = Object.freeze(["stock_sync", "restock"]);

export function isPulseProtectiveTheme(theme: string | null | undefined): boolean {
  return PULSE_PROTECTIVE_THEMES.includes(String(theme ?? ""));
}

/** site_* themes are KK-site bells (do-not-list does not gate them); everything else is eBay pulse. */
export function pulseChannelForTheme(theme: string | null | undefined): string {
  return String(theme ?? "").startsWith("site_") ? "site" : "ebay";
}

export function pulsePolicyKey(channel: string, sku: string): string {
  return String(channel) + "|" + String(sku);
}

export interface PulsePolicyRowLike {
  dedupe_key: string;
  theme: string;
  sku: string | null;
}

export interface PulsePolicyDropped {
  dedupe_key: string;
  sku: string;
  theme: string;
  channel: string;
  rule_ids: string[];
  refusal: string;
}

export interface PulsePolicyPlan<T> {
  kept: T[];
  dropped: PulsePolicyDropped[];
  warned_skus: string[];
  warnRows: { bell: PolicyBellRow; decision: PolicyDecisionRow } | null;
}

function missingResult(channel: string): BrainPolicyResult {
  const propose = "Policy guard did not run for this SKU; refused (fail closed).";
  return {
    allowed: false,
    blocks: [{ rule_id: "builtin:guard_missing", kind: "guard_missing", severity: "block", channel, match: null, propose }],
    warns: [],
    refusal: propose,
  };
}

/**
 * Pure. rows = today's bell rows; results keyed by pulsePolicyKey(channel, sku).
 * Rows without a SKU (and policy_warning rows) pass untouched. A missing result fails closed.
 * Protective themes demote blocks to warns. Never touches acts_enabled.
 */
export function planPulsePolicyFilter<T extends PulsePolicyRowLike>(
  rows: T[],
  results: Map<string, BrainPolicyResult>,
  etDate: string,
): PulsePolicyPlan<T> {
  const kept: T[] = [];
  const dropped: PulsePolicyDropped[] = [];
  const warnBySku = new Map<string, PolicyHit[]>();
  for (const row of rows || []) {
    const sku = row && typeof row.sku === "string" ? row.sku.trim() : "";
    if (!sku || row.theme === POLICY_WARNING_THEME) {
      kept.push(row);
      continue;
    }
    const channel = pulseChannelForTheme(row.theme);
    const r = results.get(pulsePolicyKey(channel, sku)) ?? missingResult(channel);
    let blocks = Array.isArray(r.blocks) ? r.blocks : [];
    let warns = Array.isArray(r.warns) ? r.warns : [];
    if (blocks.length && isPulseProtectiveTheme(row.theme)) {
      warns = [...warns, ...blocks.map((b) => ({
        ...b,
        severity: "warn" as PolicySeverity,
        propose: "Protective stock bell kept. " + b.propose,
      }))];
      blocks = [];
    }
    if (blocks.length) {
      dropped.push({
        dedupe_key: row.dedupe_key,
        sku,
        theme: row.theme,
        channel,
        rule_ids: [...new Set(blocks.map((b) => b.rule_id))].sort(),
        refusal: blocks.map((b) => b.propose).join(" "),
      });
      continue;
    }
    kept.push(row);
    if (warns.length) {
      const have = warnBySku.get(sku) ?? [];
      for (const w of warns) {
        if (!have.some((h) => h.rule_id === w.rule_id && h.propose === w.propose)) have.push(w);
      }
      warnBySku.set(sku, have);
    }
  }
  const warnedSkus = [...warnBySku.keys()].sort();
  return { kept, dropped, warned_skus: warnedSkus, warnRows: buildPulsePolicyWarnRows(warnBySku, etDate) };
}

/** ONE policy_warning bell + ONE proposed decision (lever policy) for all pulse warns of the day. */
export function buildPulsePolicyWarnRows(
  warnBySku: Map<string, PolicyHit[]>,
  etDate: string,
): { bell: PolicyBellRow; decision: PolicyDecisionRow } | null {
  const skus = [...warnBySku.keys()].sort();
  if (!skus.length) return null;
  const all: Array<PolicyHit & { sku: string }> = [];
  for (const s of skus) for (const w of warnBySku.get(s) || []) all.push({ ...w, sku: s });
  if (!all.length) return null;
  const ruleIds = [...new Set(all.map((w) => w.rule_id))].sort();
  const key = etDate + ":policy-warn-pulse-" + policyHash(skus.join(",") + "|" + ruleIds.join(","));
  const sku = skus.length === 1 ? skus[0] : null;
  const title = "Policy warning on " + (sku ? sku : skus.length + " pulse SKUs");
  let propose = all.map((w) => w.sku + ": " + w.propose).join(" ");
  if (propose.length > 1000) propose = propose.slice(0, 997) + "...";
  const detail = all.length + " policy " + (all.length === 1 ? "hit" : "hits") + " on " + skus.join(", ") +
    " (" + ruleIds.join(", ") + "). Bells were kept; nothing was frozen. Fix the SKU or disable the rule.";
  const flags = {
    source: PULSE_POLICY_SOURCE,
    mode: "store",
    skus,
    rule_ids: ruleIds,
    warns: all.map((w) => ({ sku: w.sku, rule_id: w.rule_id, kind: w.kind, channel: w.channel, match: w.match, propose: w.propose })),
  };
  return {
    bell: {
      dedupe_key: key,
      theme: POLICY_WARNING_THEME,
      severity: "action",
      sku,
      title,
      detail,
      propose,
      payload: { ...flags, is_test: false },
      created_for_date: etDate,
    },
    decision: {
      actor: POLICY_ACTOR,
      lever: POLICY_LEVER,
      usage_class: "light",
      status: "proposed",
      sku,
      platform: "ebay",
      proposal: propose,
      rationale: detail,
      policy_flags: flags,
      dedupe_key: key,
      is_test: false,
    },
  };
}

// ---------------------------------------------------------------
// brain/27-policy-guard phase 10 — mode "policy_ingest" on brain-ebay-pulse (pure helpers).
// INGEST.md line: TOKEN_HELPER: supabase/functions/_shared/ebayUtils.ts (copied; no other branch).
// TOKEN_HELPER => only the two documented read-only GETs below, then ONE proposed decision (lever policy,
// usage_class light) + ONE policy_warning bell. NO_TOKEN_HELPER => ingest_not_configured, zero writes.
// Never an eBay write path. Never on a cron. Never touches acts_enabled. Summary counts only (no listing body).
// ---------------------------------------------------------------

export const POLICY_INGEST_MODE = "policy_ingest";
export type PolicyIngestTokenLine = "TOKEN_HELPER" | "NO_TOKEN_HELPER";
/** Copied from INGEST.md (phase 1 line). */
export const POLICY_INGEST_TOKEN_LINE: PolicyIngestTokenLine = "TOKEN_HELPER";
export const POLICY_INGEST_NOT_CONFIGURED = "ingest_not_configured";

export interface PolicyIngestGet {
  key: "listing_violation_summary" | "seller_standards_profile";
  method: "GET";
  path: string;
}

/**
 * The ONLY eBay endpoint policy_ingest may call (GET). The Sell Compliance API
 * (listing_violation_summary) was decommissioned by eBay on 2026-03-30; it is never called and is
 * recorded as skipped (POLICY_COMPLIANCE_DECOMMISSIONED). Justin checks compliance by hand in
 * Seller Hub > Performance (owner 2026-12-10).
 */
export const POLICY_INGEST_GETS: readonly PolicyIngestGet[] = Object.freeze([
  { key: "seller_standards_profile", method: "GET", path: "/sell/analytics/v1/seller_standards_profile" },
] as PolicyIngestGet[]);

export const POLICY_COMPLIANCE_DECOMMISSIONED = "decommissioned_2026_03_30";

export interface PolicyIngestRead {
  key: string;
  path: string;
  http: number | null;
  ok: boolean;
  /** Short error label (eBay error message / scope error), never a token or listing body. */
  error: string | null;
  summary: Record<string, unknown>;
  /** true when the read was deliberately not made (not a failure, never bells). */
  skipped?: boolean;
}

/** Recorded entry for the decommissioned Sell Compliance read. No call, not a failure. */
export function complianceDecommissionedRead(): PolicyIngestRead {
  return {
    key: "listing_violation_summary",
    path: "/sell/compliance/v1/listing_violation_summary",
    http: null,
    ok: false,
    error: POLICY_COMPLIANCE_DECOMMISSIONED,
    summary: {},
    skipped: true,
  };
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** listing_violation_summary => { total_listings, by_type } (counts only). */
export function summarizeViolationSummary(body: unknown): { total_listings: number; by_type: Record<string, number> } {
  const list = body && typeof body === "object" && Array.isArray((body as Record<string, unknown>).violationSummaries)
    ? (body as Record<string, unknown>).violationSummaries as Array<Record<string, unknown>>
    : [];
  const byType: Record<string, number> = {};
  let total = 0;
  for (const s of list) {
    const t = String(s?.complianceType ?? "UNKNOWN").slice(0, 60);
    const c = num(s?.listingCount);
    byType[t] = (byType[t] ?? 0) + c;
    total += c;
  }
  return { total_listings: total, by_type: byType };
}

/** seller_standards_profile => [{ program, cycle, level }] (levels only, no metric detail). */
export function summarizeSellerStandards(body: unknown): { profiles: Array<{ program: string; cycle: string; level: string }>; below_standard: boolean } {
  const list = body && typeof body === "object" && Array.isArray((body as Record<string, unknown>).standardsProfiles)
    ? (body as Record<string, unknown>).standardsProfiles as Array<Record<string, unknown>>
    : [];
  const profiles = list.map((p) => ({
    program: String(p?.program ?? "").slice(0, 60),
    cycle: String((p?.cycle as Record<string, unknown> | undefined)?.cycleType ?? "").slice(0, 30),
    level: String(p?.standardsLevel ?? "").slice(0, 30),
  }));
  return { profiles, below_standard: profiles.some((p) => p.level === "BELOW_STANDARD") };
}

/** Short, secret-free error label from an eBay error body. */
export function ingestErrorLabel(http: number | null, body: unknown): string {
  const errs = body && typeof body === "object" && Array.isArray((body as Record<string, unknown>).errors)
    ? (body as Record<string, unknown>).errors as Array<Record<string, unknown>>
    : [];
  const first = errs[0] || {};
  const msg = String(first.message ?? first.longMessage ?? "").replace(/\s+/g, " ").slice(0, 160);
  const id = first.errorId != null ? String(first.errorId) : "";
  const scope = http === 403 || /scope|insufficient|access denied/i.test(msg) ? "scope_or_access" : "";
  return ["http_" + (http ?? "none"), scope, id ? "id_" + id : "", msg].filter(Boolean).join(": ");
}

/** ONE policy_warning bell + ONE proposed decision (lever policy) summarizing the ingest reads. Idempotent per ET day. */
export function buildPolicyIngestRows(reads: PolicyIngestRead[], etDate: string): { bell: PolicyBellRow; decision: PolicyDecisionRow } {
  const rs = Array.isArray(reads) ? reads : [];
  const viol = rs.find((r) => r.key === "listing_violation_summary");
  const std = rs.find((r) => r.key === "seller_standards_profile");
  const violTotal = viol && viol.ok ? num((viol.summary as Record<string, unknown>).total_listings) : 0;
  const below = Boolean(std && std.ok && (std.summary as Record<string, unknown>).below_standard);
  const failed = rs.filter((r) => !r.ok && !r.skipped);
  const violSkipped = Boolean(viol && viol.skipped);
  const needsLook = violTotal > 0 || below || failed.length > 0;
  const key = etDate + ":policy-ingest";
  const parts: string[] = [];
  if (viol) parts.push(violSkipped ? "compliance not checked by API (decommissioned 2026-03-30; check Seller Hub > Performance by hand)" : viol.ok ? violTotal + " listing(s) with compliance violations" : "violation summary not read (" + (viol.error ?? "error") + ")");
  if (std) parts.push(std.ok ? (below ? "seller standards BELOW_STANDARD" : "seller standards ok") : "seller standards not read (" + (std.error ?? "error") + ")");
  const detail = "eBay compliance read: " + parts.join("; ") + ". Read only; nothing was frozen or changed.";
  let propose = violTotal > 0
    ? "Open eBay Seller Hub listing quality and fix the flagged listings (correct the SKU, do not end it automatically)."
    : below
    ? "Review seller standards in Seller Hub before raising volume."
    : failed.length
    ? "A read failed; recorded as a result. Do not add scopes from this alert."
    : "No compliance violations reported. No action needed.";
  if (propose.length > 1000) propose = propose.slice(0, 997) + "...";
  const flags = {
    source: PULSE_POLICY_SOURCE,
    compliance_api: violSkipped ? POLICY_COMPLIANCE_DECOMMISSIONED : viol ? "read" : "absent",
    mode: POLICY_INGEST_MODE,
    token_line: POLICY_INGEST_TOKEN_LINE,
    reads: rs.map((r) => ({ key: r.key, path: r.path, http: r.http, ok: r.ok, error: r.error, summary: r.summary })),
    violation_listings: violTotal,
    below_standard: below,
    failed_reads: failed.map((r) => r.key),
  };
  return {
    bell: {
      dedupe_key: key,
      theme: POLICY_WARNING_THEME,
      severity: needsLook ? "action" : "info",
      sku: null,
      title: "eBay compliance read" + (violTotal > 0 ? ": " + violTotal + " flagged" : below ? ": below standard" : failed.length ? ": read failed" : ": clean"),
      detail,
      propose,
      payload: { ...flags, is_test: false },
      created_for_date: etDate,
    },
    decision: {
      actor: POLICY_ACTOR,
      lever: POLICY_LEVER,
      usage_class: "light",
      status: "proposed",
      sku: null,
      platform: "ebay",
      proposal: propose,
      rationale: detail,
      policy_flags: flags,
      dedupe_key: key,
      is_test: false,
    },
  };
}
