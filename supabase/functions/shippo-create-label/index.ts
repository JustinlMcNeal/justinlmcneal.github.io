// supabase/functions/shippo-create-label/index.ts
// Buy a USPS shipping label for one order via Shippo.
// Idempotent: refuses to purchase if a non-voided label already exists.
// Phase 1c: After label purchase, auto-pushes tracking to eBay for eBay orders.
// Phase 7B: After label purchase, auto-pushes tracking to Amazon for Amazon orders.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getAccessToken, EBAY_API } from "../_shared/ebayUtils.ts";
import {
  amazonOrderIdFromSession,
  confirmAmazonShipment,
} from "../_shared/amazonConfirmShipmentUtils.ts";
import { resolveAmazonCredentials } from "../_shared/amazonPtdAuthUtils.ts";
import { readSyncEnvConfig } from "../_shared/amazonSyncAccountUtils.ts";
import {
  formatValidationError,
  type ShipFromAddress,
  validateShippingAddressWithShippo,
} from "../_shared/shippoAddressValidation.ts";
import {
  buyEbayLabelFromQuote,
  createEbayShippingQuote,
  downloadEbayLabelFile,
  ebayShipPageUrl,
  estimateEbayLabelCents,
} from "../_shared/ebayLabelLogistics.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey  = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const shippoKey   = Deno.env.get("SHIPPO_API_KEY")!;

const SHIPPO_BASE = "https://api.goshippo.com";

const cors = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

async function shippo(path: string, method = "GET", body?: unknown) {
  const opts: RequestInit = {
    method,
    headers: {
      "Authorization": `ShippoToken ${shippoKey}`,
      "Content-Type":  "application/json",
    },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${SHIPPO_BASE}${path}`, opts);
  const data = await res.json();
  if (!res.ok) {
    const msg = typeof data === "object" ? JSON.stringify(data) : String(data);
    throw new Error(`Shippo ${method} ${path} ${res.status}: ${msg}`);
  }
  return data;
}

async function resolveOrderWeightG(
  sb: ReturnType<typeof createClient>,
  sessionId: string,
  storedWeight: unknown,
): Promise<number> {
  const stored = Number(storedWeight);
  if (Number.isFinite(stored) && stored > 0) return stored;

  const { data: lines } = await sb
    .from("line_items_raw")
    .select("product_id, quantity, item_weight_g")
    .eq("stripe_checkout_session_id", sessionId);

  const missing: Array<{ code: string; qty: number }> = [];
  let total = 0;
  for (const line of lines || []) {
    const qty = Number(line.quantity) > 0 ? Number(line.quantity) : 1;
    const itemWeight = Number(line.item_weight_g);
    if (Number.isFinite(itemWeight) && itemWeight > 0) {
      total += itemWeight * qty;
      continue;
    }
    const code = String(line.product_id || "").trim();
    if (code) missing.push({ code, qty });
  }

  if (missing.length) {
    const codes = [...new Set(missing.map((row) => row.code))];
    const { data: products } = await sb
      .from("products")
      .select("code, weight_g")
      .in("code", codes);
    const weights = new Map(
      (products || []).map((product) => [String(product.code), Number(product.weight_g)]),
    );
    for (const row of missing) {
      const weight = weights.get(row.code);
      if (Number.isFinite(weight) && (weight as number) > 0) {
        total += (weight as number) * row.qty;
      }
    }
  }

  return total;
}

interface CreateLabelRequest {
  stripe_checkout_session_id: string;
  preset_id?: string; // UUID from package_presets — null → use default
  action?: "buy" | "quote";
  provider?: "shippo" | "ebay";
}

type LabelOrder = {
  kk_order_id: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone_number: string | null;
  street_address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  country: string | null;
  total_weight_g: number | null;
};

type LabelPreset = {
  id: string;
  name: string;
  length_in: number | string;
  width_in: number | string;
  height_in: number | string | null;
};

async function loadLabelContext(
  sb: ReturnType<typeof createClient>,
  sessionId: string,
  presetId?: string,
) {
  const { data: order, error: orderErr } = await sb
    .from("orders_raw")
    .select("kk_order_id, first_name, last_name, email, phone_number, street_address, city, state, zip, country, total_weight_g")
    .eq("stripe_checkout_session_id", sessionId)
    .single();
  if (orderErr || !order) {
    return { error: json({ error: "Order not found", detail: orderErr?.message || "no data" }, 404) };
  }

  const { data: fromSetting } = await sb
    .from("site_settings")
    .select("value")
    .eq("key", "ship_from_address")
    .single();
  if (!fromSetting?.value) return { error: json({ error: "Ship-from address not configured" }, 500) };
  const fromAddr = fromSetting.value as ShipFromAddress;

  const addressCheck = await validateShippingAddressWithShippo(order, shippoKey, fromAddr);
  if (!addressCheck.is_valid) {
    return {
      error: json({
        error: "Shipping address is not valid for label purchase.",
        address_validation: {
          is_valid: false,
          local_issues: addressCheck.local_issues,
          messages: addressCheck.messages,
          suggested: addressCheck.suggested ?? null,
        },
        detail: formatValidationError(addressCheck),
      }, 422),
    };
  }

  let presetQuery = sb.from("package_presets").select("*");
  if (presetId) presetQuery = presetQuery.eq("id", presetId);
  else presetQuery = presetQuery.eq("is_default", true);
  const { data: preset } = await presetQuery.single();
  if (!preset) return { error: json({ error: "Package preset not found" }, 404) };

  const weightG = await resolveOrderWeightG(sb, sessionId, order.total_weight_g);
  const weightOz = Math.max(1, Math.round((weightG || 100) / 28.3495));
  return {
    order: order as LabelOrder,
    fromAddr,
    preset: preset as LabelPreset,
    weightG: weightG || 100,
    weightOz,
  };
}

async function quoteShippoRate(
  order: LabelOrder,
  fromAddr: ShipFromAddress,
  preset: LabelPreset,
  weightOz: number,
) {
  const shipment = await shippo("/shipments/", "POST", {
    address_from: {
      name: fromAddr.name,
      street1: fromAddr.street1,
      city: fromAddr.city,
      state: fromAddr.state,
      zip: fromAddr.zip,
      country: fromAddr.country || "US",
      phone: fromAddr.phone,
      email: fromAddr.email,
    },
    address_to: {
      name: `${order.first_name || ""} ${order.last_name || ""}`.trim(),
      street1: order.street_address,
      city: order.city,
      state: order.state,
      zip: order.zip,
      country: order.country || "US",
      phone: order.phone_number || "",
      email: order.email || "",
    },
    parcels: [{
      length: String(preset.length_in),
      width: String(preset.width_in),
      height: String(preset.height_in ?? 1),
      distance_unit: "in",
      weight: String(weightOz),
      mass_unit: "oz",
    }],
    async: false,
  });

  const uspsRates = (shipment.rates || [])
    .filter((r: { provider: string }) => r.provider === "USPS")
    .sort((a: { amount: string }, b: { amount: string }) => parseFloat(a.amount) - parseFloat(b.amount));
  const cheapest = uspsRates[0];
  if (!cheapest) {
    return { available: false, error: "No USPS rates available for this shipment" };
  }
  return {
    available: true,
    actual: true,
    amount_cents: Math.round(parseFloat(cheapest.amount) * 100),
    carrier: cheapest.provider,
    service: cheapest.servicelevel?.name || cheapest.servicelevel_name || "",
    estimated_days: cheapest.estimated_days ?? null,
  };
}

async function quoteEbayRate(
  sb: ReturnType<typeof createClient>,
  sessionId: string,
  order: LabelOrder,
  fromAddr: ShipFromAddress,
  preset: LabelPreset,
  weightG: number,
) {
  const openUrl = ebayShipPageUrl(sessionId);
  try {
    const quote = await createEbayShippingQuote(sb, {
      sessionId,
      from: fromAddr,
      to: {
        name: `${order.first_name || ""} ${order.last_name || ""}`.trim(),
        street1: String(order.street_address || ""),
        city: String(order.city || ""),
        state: String(order.state || ""),
        zip: String(order.zip || ""),
        country: String(order.country || "US"),
        phone: String(order.phone_number || ""),
      },
      lengthIn: Number(preset.length_in) || 8,
      widthIn: Number(preset.width_in) || 6,
      heightIn: Number(preset.height_in) || 1,
      weightG,
    });
    if (quote.cheapest) {
      return {
        available: true,
        actual: true,
        can_buy_api: true,
        amount_cents: quote.cheapest.amount_cents,
        carrier: quote.cheapest.carrier,
        service: quote.cheapest.service,
        shipping_quote_id: quote.shipping_quote_id,
        rate_id: quote.cheapest.rate_id,
        open_url: openUrl,
        rates: quote.rates,
      };
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    const estimate = await estimateEbayLabelCents(sb, weightG);
    return {
      available: Boolean(estimate),
      actual: false,
      can_buy_api: false,
      amount_cents: estimate?.amount_cents ?? null,
      carrier: "eBay",
      service: estimate?.service || "eBay label",
      sample_count: estimate?.sample_count ?? 0,
      open_url: openUrl,
      reason,
    };
  }

  const estimate = await estimateEbayLabelCents(sb, weightG);
  return {
    available: Boolean(estimate),
    actual: false,
    can_buy_api: false,
    amount_cents: estimate?.amount_cents ?? null,
    carrier: "eBay",
    service: estimate?.service || "eBay label",
    sample_count: estimate?.sample_count ?? 0,
    open_url: openUrl,
    reason: "eBay returned no live rates for this package.",
  };
}

async function buyEbayLabel(
  sb: ReturnType<typeof createClient>,
  sessionId: string,
  presetId?: string,
) {
  const { data: existing } = await sb
    .from("fulfillment_shipments")
    .select("label_status, tracking_number, label_url, carrier, service, label_cost_cents")
    .eq("stripe_checkout_session_id", sessionId)
    .maybeSingle();
  if (existing?.tracking_number && existing.label_status && !["pending", "voided"].includes(existing.label_status)) {
    return json({
      success: true,
      duplicate: true,
      data: {
        tracking_number: existing.tracking_number,
        label_url: existing.label_url,
        carrier: existing.carrier,
        service: existing.service,
        label_cost_cents: existing.label_cost_cents,
      },
    });
  }

  const ctx = await loadLabelContext(sb, sessionId, presetId);
  if ("error" in ctx && ctx.error) return ctx.error;
  const quote = await quoteEbayRate(sb, sessionId, ctx.order, ctx.fromAddr, ctx.preset, ctx.weightG);
  if (!quote.can_buy_api || !quote.shipping_quote_id || !quote.rate_id) {
    return json({
      error: "eBay did not return a live label to buy from this page.",
      detail: quote.reason || "Open eBay to buy this label.",
      open_url: quote.open_url,
      estimate: quote,
    }, 409);
  }

  const bought = await buyEbayLabelFromQuote(sb, quote.shipping_quote_id, quote.rate_id);
  let storagePath: string | null = null;
  try {
    const file = await downloadEbayLabelFile(sb, bought.shipment_id, bought.label_url);
    const filePath = `${ctx.order.kk_order_id || sessionId}.${file.ext}`;
    const { error: uploadErr } = await sb.storage
      .from("labels")
      .upload(filePath, file.bytes, { contentType: file.contentType, upsert: true });
    if (!uploadErr) storagePath = filePath;
    else console.error("[shippo-create-label] eBay label upload error:", uploadErr.message);
  } catch (dlErr: unknown) {
    console.error("[shippo-create-label] eBay label download error:", dlErr instanceof Error ? dlErr.message : String(dlErr));
  }

  const nowIso = new Date().toISOString();
  const labelCostCents = bought.amount_cents || quote.amount_cents || 0;
  const { error: upsertErr } = await sb
    .from("fulfillment_shipments")
    .upsert({
      stripe_checkout_session_id: sessionId,
      kk_order_id: ctx.order.kk_order_id,
      label_status: "label_purchased",
      tracking_number: bought.tracking_number,
      tracking_url: bought.tracking_number
        ? `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(bought.tracking_number)}`
        : null,
      carrier: bought.carrier,
      service: bought.service,
      label_cost_cents: labelCostCents,
      label_url: storagePath,
      label_purchased_at: nowIso,
      tracking_pushed_to_ebay: true,
      notes: bought.shipment_id ? `ebay_shipment_id=${bought.shipment_id}` : null,
      updated_at: nowIso,
    }, { onConflict: "stripe_checkout_session_id" });

  if (upsertErr) {
    console.error("[shippo-create-label] eBay upsert error:", upsertErr.message);
  }

  return json({
    success: true,
    data: {
      tracking_number: bought.tracking_number,
      tracking_url: bought.tracking_number
        ? `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(bought.tracking_number)}`
        : null,
      label_url: storagePath,
      carrier: bought.carrier,
      service: bought.service,
      label_cost_cents: labelCostCents,
      shipment_id: bought.shipment_id,
    },
  });
}

// ── eBay Carrier Code Mapping ──
const CARRIER_MAP: Record<string, string> = {
  usps: "USPS", ups: "UPS", fedex: "FEDEX", dhl_express: "DHL",
};

/** Push tracking number to eBay Fulfillment API for eBay orders */
async function pushTrackingToEbay(
  sb: ReturnType<typeof createClient>,
  sessionId: string,
  trackingNumber: string,
  carrier: string,
) {
  const ebayOrderId = sessionId.replace("ebay_api_", "");
  const ebayCarrier = CARRIER_MAP[carrier.toLowerCase()] || carrier.toUpperCase();

  // Resolve eBay line item IDs from our DB
  const { data: lineItems } = await sb
    .from("line_items_raw")
    .select("stripe_line_item_id, quantity")
    .eq("stripe_checkout_session_id", sessionId);

  if (!lineItems?.length) {
    throw new Error(`No line items found for eBay order ${ebayOrderId}`);
  }

  const ebayLineItems = lineItems.map((li) => ({
    lineItemId: li.stripe_line_item_id.replace("ebay_li_", ""),
    quantity: li.quantity || 1,
  }));

  const token = await getAccessToken(sb);

  const resp = await fetch(
    `${EBAY_API}/sell/fulfillment/v1/order/${ebayOrderId}/shipping_fulfillment`,
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Accept-Language": "en-US",
      },
      body: JSON.stringify({
        trackingNumber,
        shippingCarrierCode: ebayCarrier,
        lineItems: ebayLineItems,
      }),
    },
  );

  if (!resp.ok) {
    const errBody = await resp.text();
    throw new Error(`eBay fulfillment POST ${resp.status}: ${errBody}`);
  }

  // Extract fulfillmentId from Location header (eBay returns it there on 201)
  const location = resp.headers.get("Location") || "";
  const fulfillmentId = location.split("/").pop() || "";

  return fulfillmentId;
}

/** Push tracking number to Amazon Orders API for Amazon MFN orders */
async function pushTrackingToAmazon(
  sb: ReturnType<typeof createClient>,
  sessionId: string,
  trackingNumber: string,
  carrier: string,
) {
  const amazonOrderId = amazonOrderIdFromSession(sessionId);
  if (!amazonOrderId) throw new Error(`Invalid Amazon session ${sessionId}`);

  const syncEnv = readSyncEnvConfig();
  if (!syncEnv.lwaClientId || !syncEnv.lwaClientSecret) {
    throw new Error("Amazon SP-API not configured");
  }

  const credResult = await resolveAmazonCredentials(sb, null, syncEnv);
  if (!credResult.ok) throw new Error(`Amazon auth failed: ${credResult.error}`);

  const { data: lineItems } = await sb
    .from("line_items_raw")
    .select("stripe_line_item_id, quantity")
    .eq("stripe_checkout_session_id", sessionId);

  if (!lineItems?.length) {
    throw new Error(`No line items found for Amazon order ${amazonOrderId}`);
  }

  const marketplaceId = credResult.creds.account.marketplace_ids?.[0] || "ATVPDKIKX0DER";
  const confirmResult = await confirmAmazonShipment(credResult.creds, {
    amazonOrderId,
    marketplaceId,
    trackingNumber,
    carrier,
    lineItems,
  });

  if (!confirmResult.ok) {
    throw new Error(`Amazon confirmShipment failed: ${confirmResult.error}`);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { stripe_checkout_session_id, preset_id, action, provider } = (await req.json()) as CreateLabelRequest;
    if (!stripe_checkout_session_id) return json({ error: "Missing stripe_checkout_session_id" }, 400);

    const sb = createClient(supabaseUrl, serviceKey);

    if (action === "quote") {
      const ctx = await loadLabelContext(sb, stripe_checkout_session_id, preset_id);
      if ("error" in ctx && ctx.error) return ctx.error;
      const shippoQuote = await quoteShippoRate(ctx.order, ctx.fromAddr, ctx.preset, ctx.weightOz);
      const ebayQuote = stripe_checkout_session_id.startsWith("ebay_")
        ? await quoteEbayRate(sb, stripe_checkout_session_id, ctx.order, ctx.fromAddr, ctx.preset, ctx.weightG)
        : null;
      return json({
        success: true,
        action: "quote",
        weight_g: ctx.weightG,
        weight_oz: ctx.weightOz,
        preset: {
          id: ctx.preset.id,
          name: ctx.preset.name,
          length_in: ctx.preset.length_in,
          width_in: ctx.preset.width_in,
          height_in: ctx.preset.height_in ?? 1,
        },
        shippo: shippoQuote,
        ebay: ebayQuote,
      });
    }

    if (provider === "ebay") {
      if (!stripe_checkout_session_id.startsWith("ebay_")) {
        return json({ error: "eBay labels are only for eBay orders." }, 400);
      }
      return await buyEbayLabel(sb, stripe_checkout_session_id, preset_id);
    }

    // ── 1. Idempotency check ──
    const { data: existing } = await sb
      .from("fulfillment_shipments")
      .select("shippo_transaction_id, label_status, label_url, tracking_number, carrier, service, label_cost_cents")
      .eq("stripe_checkout_session_id", stripe_checkout_session_id)
      .single();

    if (
      existing?.tracking_number &&
      existing.label_status &&
      !["pending", "voided"].includes(existing.label_status)
    ) {
      return json({
        success: true,
        duplicate: true,
        data: {
          tracking_number: existing.tracking_number,
          label_url:       existing.label_url,
          carrier:         existing.carrier,
          service:         existing.service,
          label_cost_cents: existing.label_cost_cents,
        },
      });
    }

    // ── 2. Fetch order ──
    const { data: order, error: orderErr } = await sb
      .from("orders_raw")
      .select("kk_order_id, first_name, last_name, email, phone_number, street_address, city, state, zip, country, total_weight_g")
      .eq("stripe_checkout_session_id", stripe_checkout_session_id)
      .single();

    if (orderErr || !order) {
      console.error("[shippo-create-label] order lookup failed:", JSON.stringify({ orderErr, sessionId: stripe_checkout_session_id }));
      return json({ error: "Order not found", detail: orderErr?.message || "no data" }, 404);
    }

    // ── 3. Fetch ship-from address ──
    const { data: fromSetting } = await sb
      .from("site_settings")
      .select("value")
      .eq("key", "ship_from_address")
      .single();

    if (!fromSetting?.value) return json({ error: "Ship-from address not configured" }, 500);
    const fromAddr = fromSetting.value as ShipFromAddress;

    const addressCheck = await validateShippingAddressWithShippo(order, shippoKey, fromAddr);
    if (!addressCheck.is_valid) {
      return json({
        error: "Shipping address is not valid for label purchase.",
        address_validation: {
          is_valid: false,
          local_issues: addressCheck.local_issues,
          messages: addressCheck.messages,
          suggested: addressCheck.suggested ?? null,
        },
        detail: formatValidationError(addressCheck),
      }, 422);
    }

    // ── 4. Fetch package preset ──
    let presetQuery = sb.from("package_presets").select("*");
    if (preset_id) {
      presetQuery = presetQuery.eq("id", preset_id);
    } else {
      presetQuery = presetQuery.eq("is_default", true);
    }
    const { data: preset } = await presetQuery.single();
    if (!preset) return json({ error: "Package preset not found" }, 404);

    // ── 5. Build Shippo shipment ──
    const weightG = await resolveOrderWeightG(sb, stripe_checkout_session_id, order.total_weight_g);
    const weightOz = Math.max(1, Math.round((weightG || 100) / 28.3495));
    const parcel: Record<string, unknown> = {
      length: String(preset.length_in),
      width:  String(preset.width_in),
      height: String(preset.height_in ?? 1), // flat → 1"
      distance_unit: "in",
      weight: String(weightOz),
      mass_unit: "oz",
    };

    const shipment = await shippo("/shipments/", "POST", {
      address_from: {
        name:    fromAddr.name,
        street1: fromAddr.street1,
        city:    fromAddr.city,
        state:   fromAddr.state,
        zip:     fromAddr.zip,
        country: fromAddr.country || "US",
        phone:   fromAddr.phone,
        email:   fromAddr.email,
      },
      address_to: {
        name:    `${order.first_name || ""} ${order.last_name || ""}`.trim(),
        street1: order.street_address,
        city:    order.city,
        state:   order.state,
        zip:     order.zip,
        country: order.country || "US",
        phone:   order.phone_number || "",
        email:   order.email || "",
      },
      parcels: [parcel],
      async: false,
    });

    // ── 6. Pick cheapest USPS rate ──
    const uspsRates = (shipment.rates || [])
      .filter((r: { provider: string }) => r.provider === "USPS")
      .sort((a: { amount: string }, b: { amount: string }) => parseFloat(a.amount) - parseFloat(b.amount));

    if (!uspsRates.length) {
      return json({ error: "No USPS rates available for this shipment", shipment_id: shipment.object_id }, 422);
    }

    const cheapest = uspsRates[0];

    // ── 7. Purchase the label (transaction) ──
    const transaction = await shippo("/transactions/", "POST", {
      rate: cheapest.object_id,
      label_file_type: "PNG",
      async: false,
    });

    if (transaction.status !== "SUCCESS") {
      const msgs = (transaction.messages || []).map((m: { text: string }) => m.text).join("; ");
      return json({ error: `Label purchase failed: ${msgs || transaction.status}` }, 422);
    }

    // ── 8. Download label PNG → upload to Supabase Storage ──
    let storagePath: string | null = null;
    try {
      const pngRes = await fetch(transaction.label_url);
      if (pngRes.ok) {
        const pngBlob = await pngRes.blob();
        const filePath = `${order.kk_order_id || stripe_checkout_session_id}.png`;
        const { error: uploadErr } = await sb.storage
          .from("labels")
          .upload(filePath, pngBlob, { contentType: "image/png", upsert: true });

        if (!uploadErr) storagePath = filePath;
        else console.error("[shippo-create-label] Storage upload error:", uploadErr.message);
      }
    } catch (dlErr: unknown) {
      console.error("[shippo-create-label] Label download error:", dlErr instanceof Error ? dlErr.message : String(dlErr));
    }

    // ── 9. Update fulfillment_shipments ──
    const nowIso = new Date().toISOString();
    const labelCostCents = Math.round(parseFloat(cheapest.amount) * 100);

    const { error: upsertErr } = await sb
      .from("fulfillment_shipments")
      .upsert({
        stripe_checkout_session_id,
        kk_order_id: order.kk_order_id,
        label_status: "label_purchased",
        shippo_transaction_id: transaction.object_id,
        shippo_rate_id: cheapest.object_id,
        tracking_number: transaction.tracking_number,
        tracking_url: transaction.tracking_url_provider,
        carrier: cheapest.provider,
        service: cheapest.servicelevel?.name || cheapest.servicelevel_name || "",
        label_cost_cents: labelCostCents,
        label_url: storagePath, // Supabase Storage path (not Shippo URL)
        label_purchased_at: nowIso,
        updated_at: nowIso,
      }, { onConflict: "stripe_checkout_session_id" });

    if (upsertErr) {
      console.error("[shippo-create-label] upsert error:", upsertErr.message);
      // Label was purchased but DB write failed — return label data anyway
      return json({
        success: true,
        warning: "Label purchased but DB update failed — tracking saved in Shippo",
        data: {
          tracking_number: transaction.tracking_number,
          label_cost_cents: labelCostCents,
          carrier: cheapest.provider,
          service: cheapest.servicelevel?.name || "",
          transaction_id: transaction.object_id,
        },
      });
    }

    // ── 10. Push tracking to eBay (if eBay order) ──
    let trackingPushedToEbay = false;
    let ebayFulfillmentId: string | null = null;
    let trackingPushedToAmazon = false;
    if (stripe_checkout_session_id.startsWith("ebay_api_")) {
      try {
        ebayFulfillmentId = await pushTrackingToEbay(
          sb, stripe_checkout_session_id, transaction.tracking_number, cheapest.provider,
        );
        trackingPushedToEbay = true;
        console.log(`[shippo-create-label] eBay tracking pushed: fulfillmentId=${ebayFulfillmentId}`);
      } catch (ebayErr: unknown) {
        const ebayMsg = ebayErr instanceof Error ? ebayErr.message : String(ebayErr);
        console.error("[shippo-create-label] eBay tracking push failed:", ebayMsg);
        // Don't fail — label is already purchased. Admin can retry.
      }

      // Update fulfillment_shipments with eBay sync status
      await sb
        .from("fulfillment_shipments")
        .update({
          tracking_pushed_to_ebay: trackingPushedToEbay,
          ebay_fulfillment_id: ebayFulfillmentId,
          updated_at: new Date().toISOString(),
        })
        .eq("stripe_checkout_session_id", stripe_checkout_session_id);
    }

    if (stripe_checkout_session_id.startsWith("amazon_")) {
      try {
        await pushTrackingToAmazon(
          sb,
          stripe_checkout_session_id,
          transaction.tracking_number,
          cheapest.provider,
        );
        trackingPushedToAmazon = true;
        console.log(`[shippo-create-label] Amazon tracking pushed for ${stripe_checkout_session_id}`);
      } catch (amazonErr: unknown) {
        const amazonMsg = amazonErr instanceof Error ? amazonErr.message : String(amazonErr);
        console.error("[shippo-create-label] Amazon tracking push failed:", amazonMsg);
      }

      await sb
        .from("fulfillment_shipments")
        .update({
          tracking_pushed_to_amazon: trackingPushedToAmazon,
          label_status: trackingPushedToAmazon ? "shipped" : "label_purchased",
          shipped_at: trackingPushedToAmazon ? nowIso : null,
          updated_at: nowIso,
        })
        .eq("stripe_checkout_session_id", stripe_checkout_session_id);
    }

    return json({
      success: true,
      data: {
        tracking_number:  transaction.tracking_number,
        tracking_url:     transaction.tracking_url_provider,
        label_url:        storagePath,
        carrier:          cheapest.provider,
        service:          cheapest.servicelevel?.name || cheapest.servicelevel_name || "",
        label_cost_cents: labelCostCents,
        transaction_id:   transaction.object_id,
        rate_amount:      cheapest.amount,
        estimated_days:   cheapest.estimated_days,
        tracking_pushed_to_ebay: trackingPushedToEbay,
        ebay_fulfillment_id: ebayFulfillmentId,
        tracking_pushed_to_amazon: trackingPushedToAmazon,
      },
    });

  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[shippo-create-label] error:", msg);
    return json({ error: msg }, 500);
  }
});
