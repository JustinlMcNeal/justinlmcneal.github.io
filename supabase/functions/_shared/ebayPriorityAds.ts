// ebayPriorityAds — manual, on-demand Promoted Listings Priority (COST_PER_CLICK) helpers.
// Used only by explicit ebay-manage-ads actions; nothing here is called by cron/brain jobs.
// eBay Marketing API v1 (spec v1.23.2):
//   SMART:  POST /ad_campaign {campaignTargetingType:"SMART", fundingStrategy:{fundingModel:"COST_PER_CLICK",
//           bidPreferences:[{maxCpc:{amount}}]}, budget:{daily:{amount}}, ...}; listings via
//           POST /ad_campaign/{id}/bulk_create_ads_by_listing_id {requests:[{listingId}]} (no ad group).
//   MANUAL: POST /ad_campaign (fundingStrategy.biddingStrategy FIXED|DYNAMIC), then POST .../ad_group
//           {name, defaultBid}, then bulk ads with adGroupId.
//   Budget: POST .../update_campaign_budget {daily:{amount}}. Smart maxCpc: POST .../update_bidding_strategy {bidPreferences}.
//   List filter: GET /ad_campaign?funding_strategy=COST_PER_CLICK
import { EBAY_API } from "./ebayUtils.ts";

const MKTG_API = `${EBAY_API}/sell/marketing/v1`;
const MIN_DAILY_BUDGET = 3; // eBay US minimum daily budget for Priority campaigns
const MIN_MAX_CPC = 0.02;
const MAX_MAX_CPC = 100;

export const PRIORITY_ACTIONS = [
  "list_priority_campaigns",
  "get_priority_campaign",
  "create_priority_campaign",
  "update_priority_campaign",
  "pause_priority_campaign",
  "resume_priority_campaign",
  "end_priority_campaign",
] as const;

type Body = Record<string, unknown>;
type Rec = Record<string, unknown>;
export interface EbayResult { ok: boolean; status: number; data: unknown; headers: Headers }
export interface ActionResult { status: number; body: Rec }

class PriorityError extends Error {
  status: number;
  details: unknown;
  constructor(message: string, status = 400, details: unknown = undefined) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function ebayFetch(token: string, method: string, url: string, body?: unknown): Promise<EbayResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    "Accept-Language": "en-US",
    "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    headers["Content-Language"] = "en-US";
  }
  const resp = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  if (resp.status === 204) return { ok: true, status: 204, data: null, headers: resp.headers };
  const text = await resp.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { rawResponse: text.slice(0, 500) };
  }
  if (!resp.ok) console.error(`[ebay-priority-ads] ${method} ${url} → ${resp.status}:`, text.slice(0, 500));
  return { ok: resp.ok, status: resp.status, data, headers: resp.headers };
}

function rec(v: unknown): Rec | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null;
}

function pick(body: Body, ...keys: string[]): unknown {
  for (const k of keys) if (body[k] !== undefined && body[k] !== null && body[k] !== "") return body[k];
  return undefined;
}

function idFromLocation(headers: Headers, data: unknown, key: string): string | null {
  const loc = headers.get("Location") || headers.get("location");
  if (loc) {
    const part = loc.split("?")[0].split("/").filter(Boolean).pop();
    if (part) return part;
  }
  const r = rec(data);
  return r?.[key] != null ? String(r[key]) : null;
}

function money(n: number): { currency: string; value: string } {
  return { currency: "USD", value: n.toFixed(2) };
}

function parseMoney(raw: unknown, name: string, min: number, max = Number.POSITIVE_INFINITY): number | undefined {
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new PriorityError(`${name} must be a number`);
  if (n < min) throw new PriorityError(`${name} must be at least ${min.toFixed(2)} (got ${n})`);
  if (n > max) throw new PriorityError(`${name} must be at most ${max.toFixed(2)} (got ${n})`);
  return Math.round(n * 100) / 100;
}

function parseDate(raw: unknown, name: string): string | undefined {
  if (raw === undefined) return undefined;
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) throw new PriorityError(`${name} must be a valid date (ISO 8601)`);
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function parseListingIds(raw: unknown): string[] {
  if (raw === undefined) return [];
  const arr = Array.isArray(raw) ? raw : String(raw).split(",");
  const ids = [...new Set(arr.map((x) => String(x).trim()).filter(Boolean))];
  if (ids.length > 500) throw new PriorityError("listing_ids supports at most 500 listings per call");
  for (const id of ids) if (!/^\d+$/.test(id)) throw new PriorityError(`Invalid listing id: ${id}`);
  return ids;
}

function campaignIdOf(body: Body): string {
  const id = String(pick(body, "campaign_id", "campaignId") ?? "").trim();
  if (!id) throw new PriorityError("campaign_id is required");
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new PriorityError("campaign_id has invalid characters");
  return id;
}

function fundingModel(c: Rec | null): string {
  return String(rec(c?.fundingStrategy)?.fundingModel || "").toUpperCase();
}

function summarizeCampaign(c: Rec): Rec {
  const fs = rec(c.fundingStrategy);
  const daily = rec(rec(c.budget)?.daily);
  const prefs = Array.isArray(fs?.bidPreferences) ? (fs!.bidPreferences as unknown[]) : [];
  const maxCpc = rec(rec(rec(prefs[0])?.maxCpc)?.amount);
  return {
    campaignId: c.campaignId ?? null,
    campaignName: c.campaignName ?? null,
    campaignStatus: c.campaignStatus ?? null,
    campaignTargetingType: c.campaignTargetingType ?? null,
    fundingModel: fs?.fundingModel ?? null,
    biddingStrategy: fs?.biddingStrategy ?? null,
    dailyBudget: daily ? { amount: rec(daily.amount), budgetStatus: daily.budgetStatus ?? null } : null,
    maxCpc: maxCpc ?? null,
    startDate: c.startDate ?? null,
    endDate: c.endDate ?? null,
    marketplaceId: c.marketplaceId ?? null,
    channels: c.channels ?? null,
  };
}

function ebayFailure(step: string, r: EbayResult, extra: Rec = {}): ActionResult {
  const hint = r.status === 403
    ? " (403: confirm sell.marketing scope and Priority/CPC eligibility for this seller)"
    : "";
  return {
    status: r.status >= 400 && r.status < 600 ? r.status : 502,
    body: { success: false, error: `${step} failed (${r.status})${hint}`, step, ebayStatus: r.status, ebayError: r.data, ...extra },
  };
}

async function getCampaignRaw(token: string, campaignId: string): Promise<Rec> {
  const r = await ebayFetch(token, "GET", `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}`);
  if (!r.ok) throw Object.assign(new PriorityError(`get campaign failed (${r.status})`, r.status, r.data), { ebay: r });
  return rec(r.data) || {};
}

async function requirePriorityCampaign(token: string, campaignId: string): Promise<Rec> {
  const c = await getCampaignRaw(token, campaignId);
  if (fundingModel(c) !== "COST_PER_CLICK") {
    throw new PriorityError(
      `Campaign ${campaignId} is not a Priority (COST_PER_CLICK) campaign (fundingModel=${fundingModel(c) || "unknown"}); refusing`,
      400,
    );
  }
  return c;
}

async function listAll(token: string, path: string, key: string): Promise<{ items: Rec[]; error?: EbayResult }> {
  const items: Rec[] = [];
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await ebayFetch(token, "GET", `${MKTG_API}${path}${sep}limit=100&offset=${offset}`);
    if (!r.ok) return { items, error: r };
    const batch = (rec(r.data)?.[key] as unknown[]) || [];
    for (const x of batch) {
      const rr = rec(x);
      if (rr) items.push(rr);
    }
    if (batch.length < 100) break;
    offset += batch.length;
  }
  return { items };
}

async function listPriorityCampaigns(token: string, body: Body): Promise<ActionResult> {
  const status = pick(body, "campaign_status", "campaignStatus");
  const q = `/ad_campaign?funding_strategy=COST_PER_CLICK${status ? `&campaign_status=${encodeURIComponent(String(status))}` : ""}`;
  const { items, error } = await listAll(token, q, "campaigns");
  if (error) return ebayFailure("list priority campaigns", error);
  const cpc = items.filter((c) => fundingModel(c) === "COST_PER_CLICK" || !fundingModel(c));
  return { status: 200, body: { success: true, count: cpc.length, campaigns: cpc.map(summarizeCampaign) } };
}

async function getPriorityCampaign(token: string, body: Body): Promise<ActionResult> {
  const campaignId = campaignIdOf(body);
  const c = await getCampaignRaw(token, campaignId);
  const isPriority = fundingModel(c) === "COST_PER_CLICK";
  // Ad groups exist only on CPC campaigns; CPS campaigns return 404 for /ad_group.
  const [groups, ads] = await Promise.all([
    isPriority
      ? listAll(token, `/ad_campaign/${encodeURIComponent(campaignId)}/ad_group`, "adGroups")
      : Promise.resolve({ items: [] as Rec[], error: undefined as EbayResult | undefined }),
    listAll(token, `/ad_campaign/${encodeURIComponent(campaignId)}/ad`, "ads"),
  ]);
  return {
    status: 200,
    body: {
      success: true,
      campaignId,
      isPriority,
      campaign: summarizeCampaign(c),
      adGroups: groups.items,
      ads: ads.items.map((a) => ({ adId: a.adId ?? null, listingId: a.listingId ?? null, adGroupId: a.adGroupId ?? null, adStatus: a.adStatus ?? null })),
      warnings: [
        groups.error ? { step: "get ad groups", ebayStatus: groups.error.status, ebayError: groups.error.data } : null,
        ads.error ? { step: "get ads", ebayStatus: ads.error.status, ebayError: ads.error.data } : null,
      ].filter(Boolean),
    },
  };
}

async function attachListings(token: string, campaignId: string, listingIds: string[], adGroupId: string | null) {
  const r = await ebayFetch(
    token,
    "POST",
    `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}/bulk_create_ads_by_listing_id`,
    { requests: listingIds.map((listingId) => (adGroupId ? { listingId, adGroupId } : { listingId })) },
  );
  const responses = ((rec(r.data)?.responses as unknown[]) || []).map((x) => rec(x) || {});
  const ads = responses.map((a) => ({
    listingId: a.listingId ?? null,
    adId: a.adId ?? null,
    adGroupId: a.adGroupId ?? null,
    statusCode: a.statusCode ?? null,
    errors: a.errors ?? null,
  }));
  const failed = ads.filter((a) => !a.adId);
  return { ok: r.ok && failed.length === 0, status: r.status, ads, raw: r.ok ? null : r.data };
}

async function createPriorityCampaign(token: string, body: Body): Promise<ActionResult> {
  const targeting = String(pick(body, "targeting_type", "targetingType", "campaignTargetingType") ?? "SMART").toUpperCase();
  if (targeting !== "SMART" && targeting !== "MANUAL") throw new PriorityError("targeting_type must be SMART or MANUAL");
  const name = String(pick(body, "campaign_name", "campaignName") ?? "").trim();
  if (!name) throw new PriorityError("campaign_name is required");
  if (name.length > 80 || /[<>]/.test(name)) throw new PriorityError("campaign_name must be <= 80 chars and contain no < or >");
  const dailyBudget = parseMoney(pick(body, "daily_budget", "dailyBudget"), "daily_budget", MIN_DAILY_BUDGET);
  if (dailyBudget === undefined) throw new PriorityError("daily_budget is required");
  const maxCpc = parseMoney(pick(body, "max_cpc", "maxCpc"), "max_cpc", MIN_MAX_CPC, MAX_MAX_CPC);
  const defaultBid = parseMoney(pick(body, "default_bid", "defaultBid"), "default_bid", MIN_MAX_CPC, MAX_MAX_CPC);
  const listingIds = parseListingIds(pick(body, "listing_ids", "listingIds"));
  if (targeting === "SMART" && maxCpc === undefined) {
    throw new PriorityError("max_cpc is required for SMART targeting (eBay requires bidPreferences.maxCpc; range 0.02-100)");
  }
  if (targeting === "MANUAL" && listingIds.length && defaultBid === undefined) {
    throw new PriorityError("default_bid is required for MANUAL targeting when listing_ids are given (ad group default bid)");
  }
  const biddingStrategy = String(pick(body, "bidding_strategy", "biddingStrategy") ?? "FIXED").toUpperCase();
  if (targeting === "MANUAL" && biddingStrategy !== "FIXED" && biddingStrategy !== "DYNAMIC") {
    throw new PriorityError("bidding_strategy must be FIXED or DYNAMIC");
  }
  let startDate = parseDate(pick(body, "start_date", "startDate"), "start_date");
  if (!startDate) {
    const d = new Date();
    d.setMinutes(d.getMinutes() - 1); // avoid clock-skew "start must be in future" rejections
    startDate = d.toISOString().replace(/\.\d{3}Z$/, "Z");
  }
  const endDate = parseDate(pick(body, "end_date", "endDate"), "end_date");
  if (endDate && new Date(endDate) <= new Date(startDate)) throw new PriorityError("end_date must be after start_date");

  const fundingStrategy: Rec = { fundingModel: "COST_PER_CLICK" };
  if (targeting === "SMART" && maxCpc !== undefined) fundingStrategy.bidPreferences = [{ maxCpc: { amount: money(maxCpc) } }];
  if (targeting === "MANUAL") fundingStrategy.biddingStrategy = biddingStrategy;
  const payload: Rec = {
    campaignName: name,
    marketplaceId: "EBAY_US",
    startDate,
    campaignTargetingType: targeting,
    channels: ["ON_SITE"],
    fundingStrategy,
    budget: { daily: { amount: money(dailyBudget) } },
  };
  if (endDate) payload.endDate = endDate;

  const created = await ebayFetch(token, "POST", `${MKTG_API}/ad_campaign`, payload);
  if (!created.ok) return ebayFailure("create campaign", created, { request: payload });
  const campaignId = idFromLocation(created.headers, created.data, "campaignId");
  if (!campaignId) {
    return { status: 502, body: { success: false, error: "Create campaign returned no campaignId", ebayStatus: created.status } };
  }

  const warnings: Rec[] = [];
  let adGroupId: string | null = null;
  if (targeting === "MANUAL" && defaultBid !== undefined) {
    const g = await ebayFetch(token, "POST", `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}/ad_group`, {
      name: String(pick(body, "ad_group_name", "adGroupName") ?? `${name} group`).slice(0, 80),
      defaultBid: money(defaultBid),
    });
    if (g.ok || g.status === 201) adGroupId = idFromLocation(g.headers, g.data, "adGroupId");
    if (!adGroupId) warnings.push({ step: "create ad group", ebayStatus: g.status, ebayError: g.data });
  }

  let ads: unknown[] = [];
  if (listingIds.length && (targeting === "SMART" || adGroupId)) {
    const att = await attachListings(token, campaignId, listingIds, targeting === "MANUAL" ? adGroupId : null);
    ads = att.ads;
    if (!att.ok) warnings.push({ step: "attach listings", ebayStatus: att.status, ebayError: att.raw, ads: att.ads });
  } else if (listingIds.length) {
    warnings.push({ step: "attach listings", skipped: true, reason: "no ad group (MANUAL campaigns need an ad group first)" });
  }

  let campaign: Rec | null = null;
  try {
    campaign = summarizeCampaign(await getCampaignRaw(token, campaignId));
  } catch (e) {
    warnings.push({ step: "read back campaign", error: e instanceof Error ? e.message : String(e) });
  }
  return {
    status: warnings.length ? 207 : 200,
    body: {
      success: warnings.length === 0,
      campaignId,
      adGroupId,
      targetingType: targeting,
      dailyBudget,
      maxCpc: targeting === "SMART" ? maxCpc ?? null : null,
      ads,
      campaign,
      warnings,
      note: "Campaign created on eBay. Charges accrue per click once it is RUNNING.",
    },
  };
}

async function updatePriorityCampaign(token: string, body: Body): Promise<ActionResult> {
  const campaignId = campaignIdOf(body);
  const c = await requirePriorityCampaign(token, campaignId);
  const dailyBudget = parseMoney(pick(body, "daily_budget", "dailyBudget"), "daily_budget", MIN_DAILY_BUDGET);
  const maxCpc = parseMoney(pick(body, "max_cpc", "maxCpc"), "max_cpc", MIN_MAX_CPC, MAX_MAX_CPC);
  const defaultBid = parseMoney(pick(body, "default_bid", "defaultBid"), "default_bid", MIN_MAX_CPC, MAX_MAX_CPC);
  if (dailyBudget === undefined && maxCpc === undefined && defaultBid === undefined) {
    throw new PriorityError("Provide daily_budget, max_cpc (SMART), or default_bid (MANUAL ad group)");
  }
  const targeting = String(c.campaignTargetingType || "MANUAL").toUpperCase();
  if (maxCpc !== undefined && targeting !== "SMART") throw new PriorityError("max_cpc only applies to SMART targeting campaigns");
  const updated: string[] = [];
  const base = `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}`;
  if (dailyBudget !== undefined) {
    const r = await ebayFetch(token, "POST", `${base}/update_campaign_budget`, { daily: { amount: money(dailyBudget) } });
    if (!r.ok) return ebayFailure("update daily budget", r, { campaignId, updated });
    updated.push("daily_budget");
  }
  if (maxCpc !== undefined) {
    const r = await ebayFetch(token, "POST", `${base}/update_bidding_strategy`, {
      bidPreferences: [{ maxCpc: { amount: money(maxCpc) } }],
    });
    if (!r.ok) return ebayFailure("update max_cpc", r, { campaignId, updated });
    updated.push("max_cpc");
  }
  let adGroupId: string | null = null;
  if (defaultBid !== undefined) {
    adGroupId = String(pick(body, "ad_group_id", "adGroupId") ?? "").trim() || null;
    if (!adGroupId) {
      const groups = await listAll(token, `/ad_campaign/${encodeURIComponent(campaignId)}/ad_group`, "adGroups");
      if (groups.items.length !== 1) {
        throw new PriorityError(`ad_group_id is required (campaign has ${groups.items.length} ad groups)`, 400);
      }
      adGroupId = String(groups.items[0].adGroupId);
    }
    const r = await ebayFetch(token, "PUT", `${base}/ad_group/${encodeURIComponent(adGroupId)}`, { defaultBid: money(defaultBid) });
    if (!r.ok) return ebayFailure("update ad group default bid", r, { campaignId, updated });
    updated.push("default_bid");
  }
  let campaign: Rec | null = null;
  try {
    campaign = summarizeCampaign(await getCampaignRaw(token, campaignId));
  } catch { /* read-back is best effort */ }
  return { status: 200, body: { success: true, campaignId, updated, adGroupId, campaign } };
}

async function changeState(token: string, body: Body, op: "pause" | "resume" | "end"): Promise<ActionResult> {
  const campaignId = campaignIdOf(body);
  const before = await requirePriorityCampaign(token, campaignId);
  const r = await ebayFetch(token, "POST", `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}/${op}`);
  if (!r.ok) return ebayFailure(`${op} campaign`, r, { campaignId, previousStatus: before.campaignStatus ?? null });
  let campaign: Rec | null = null;
  try {
    campaign = summarizeCampaign(await getCampaignRaw(token, campaignId));
  } catch { /* best effort */ }
  return { status: 200, body: { success: true, campaignId, operation: op, previousStatus: before.campaignStatus ?? null, campaign } };
}

/** Returns null when the action is not a Priority CPC action (caller continues with CPS actions). */
export async function handlePriorityAction(action: unknown, body: Body, token: string): Promise<ActionResult | null> {
  if (typeof action !== "string" || !(PRIORITY_ACTIONS as readonly string[]).includes(action)) return null;
  try {
    switch (action) {
      case "list_priority_campaigns":
        return await listPriorityCampaigns(token, body);
      case "get_priority_campaign":
        return await getPriorityCampaign(token, body);
      case "create_priority_campaign":
        return await createPriorityCampaign(token, body);
      case "update_priority_campaign":
        return await updatePriorityCampaign(token, body);
      case "pause_priority_campaign":
        return await changeState(token, body, "pause");
      case "resume_priority_campaign":
        return await changeState(token, body, "resume");
      case "end_priority_campaign":
        return await changeState(token, body, "end");
    }
  } catch (e) {
    if (e instanceof PriorityError) {
      const ebay = (e as PriorityError & { ebay?: EbayResult }).ebay;
      return {
        status: e.status,
        body: { success: false, error: e.message, ...(e.details !== undefined ? { ebayError: e.details } : {}), ...(ebay ? { ebayStatus: ebay.status } : {}) },
      };
    }
    throw e;
  }
  return null;
}
