// Shared shipping-address heuristics + Shippo USPS validation.

export type ShippingAddressFields = {
  first_name?: string | null;
  last_name?: string | null;
  street_address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  country?: string | null;
};

export type AddressValidationMessage = {
  source: string;
  text: string;
  code?: string;
  type?: string;
};

export type AddressValidationResult = {
  is_valid: boolean;
  shippo_valid: boolean;
  accepted_by_fallback: boolean;
  local_issues: string[];
  messages: AddressValidationMessage[];
  suggested?: Partial<ShippingAddressFields>;
};

export type ShipFromAddress = {
  name?: string | null;
  street1?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
};

const SHIPPO_BASE = "https://api.goshippo.com";

function trim(v: unknown, max = 200): string {
  const s = String(v ?? "").trim();
  return s.length > max ? s.slice(0, max) : s;
}

export function normalizeShippingAddress(
  input: ShippingAddressFields,
): Required<Pick<ShippingAddressFields, "street_address" | "city" | "state" | "zip" | "country">> &
  Pick<ShippingAddressFields, "first_name" | "last_name"> {
  return {
    first_name: trim(input.first_name, 80) || null,
    last_name: trim(input.last_name, 80) || null,
    street_address: trim(input.street_address, 200),
    city: trim(input.city, 120),
    state: trim(input.state, 32).toUpperCase(),
    zip: trim(input.zip, 16),
    country: (trim(input.country, 8) || "US").toUpperCase(),
  };
}

/** Fast local checks before calling Shippo (catches obvious bad data like "123"). */
export function localAddressIssues(addr: ShippingAddressFields): string[] {
  const issues: string[] = [];
  const street = trim(addr.street_address);
  const city = trim(addr.city);
  const state = trim(addr.state);
  const zip = trim(addr.zip);
  const country = (trim(addr.country) || "US").toUpperCase();

  if (!street) issues.push("Street address is required.");
  else {
    if (street.length < 5) issues.push("Street address looks too short.");
    if (!/[a-zA-Z]/.test(street)) {
      issues.push("Street address should include a street name, not only a number.");
    }
    if (/^\d+\s*$/.test(street)) {
      issues.push("Street address appears incomplete (number only).");
    }
  }

  if (!city) issues.push("City is required.");
  if (!state || state.length < 2) issues.push("State is required.");

  if (country === "US") {
    if (!zip || !/^\d{5}(-\d{4})?$/.test(zip)) {
      issues.push("ZIP code must be 5 digits (or ZIP+4).");
    }
  } else if (!zip) {
    issues.push("Postal code is required.");
  }

  return issues;
}

function mapShippoMessages(raw: unknown): AddressValidationMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((m) => {
      if (!m || typeof m !== "object") return null;
      const o = m as Record<string, unknown>;
      const text = trim(o.text);
      if (!text) return null;
      return {
        source: trim(o.source, 80) || "Shippo",
        text,
        code: trim(o.code, 80) || undefined,
        type: trim(o.type, 40) || undefined,
      };
    })
    .filter(Boolean) as AddressValidationMessage[];
}

function suggestedFromShippo(data: Record<string, unknown>): Partial<ShippingAddressFields> | undefined {
  const street1 = trim(data.street1);
  const city = trim(data.city);
  const state = trim(data.state);
  const zip = trim(data.zip);
  const country = trim(data.country);

  if (!street1 && !city && !state && !zip) return undefined;
  return {
    street_address: street1 || undefined,
    city: city || undefined,
    state: state || undefined,
    zip: zip || undefined,
    country: country || undefined,
  };
}

function streetKey(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\bAVENUE\b/g, "AVE")
    .replace(/\bSTREET\b/g, "ST")
    .replace(/\bROAD\b/g, "RD")
    .replace(/\bDRIVE\b/g, "DR")
    .replace(/\bLANE\b/g, "LN")
    .replace(/\bCOURT\b/g, "CT")
    .replace(/\s+/g, " ")
    .trim();
}

async function censusConfirmsAddress(
  addr: ReturnType<typeof normalizeShippingAddress>,
): Promise<boolean> {
  const params = new URLSearchParams({
    street: addr.street_address,
    city: addr.city,
    state: addr.state,
    zip: addr.zip.slice(0, 5),
    benchmark: "Public_AR_Current",
    format: "json",
  });
  const res = await fetch(
    `https://geocoding.geo.census.gov/geocoder/locations/address?${params.toString()}`,
  );
  if (!res.ok) return false;
  const data = await res.json().catch(() => ({}));
  const matches = Array.isArray(data?.result?.addressMatches) ? data.result.addressMatches : [];
  const submitted = streetKey(`${addr.street_address} ${addr.city} ${addr.state} ${addr.zip.slice(0, 5)}`);
  const house = (addr.street_address.match(/^\d+/) || [])[0] || "";

  return matches.some((match: { matchedAddress?: string }) => {
    const matched = streetKey(String(match?.matchedAddress || ""));
    if (!matched) return false;
    if (house && !matched.startsWith(`${house} `)) return false;
    if (!matched.includes(streetKey(addr.city))) return false;
    if (!matched.includes(addr.zip.slice(0, 5))) return false;
    const submittedStreet = streetKey(addr.street_address);
    return matched.includes(submittedStreet) || submitted.includes(matched);
  });
}

async function uspsCanRateAddress(
  addr: ReturnType<typeof normalizeShippingAddress>,
  shippoKey: string,
  fromAddr: ShipFromAddress,
): Promise<boolean> {
  const street1 = trim(fromAddr.street1);
  const city = trim(fromAddr.city);
  const state = trim(fromAddr.state);
  const zip = trim(fromAddr.zip);
  if (!street1 || !city || !state || !zip) return false;

  const name = [addr.first_name, addr.last_name].filter(Boolean).join(" ").trim() || "Customer";
  const res = await fetch(`${SHIPPO_BASE}/shipments/`, {
    method: "POST",
    headers: {
      Authorization: `ShippoToken ${shippoKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      address_from: {
        name: trim(fromAddr.name) || "Karry Kraze",
        street1,
        city,
        state,
        zip,
        country: (trim(fromAddr.country) || "US").toUpperCase(),
        phone: trim(fromAddr.phone, 32),
        email: trim(fromAddr.email, 120),
      },
      address_to: {
        name,
        street1: addr.street_address,
        city: addr.city,
        state: addr.state,
        zip: addr.zip,
        country: addr.country,
      },
      parcels: [{
        length: "8",
        width: "6",
        height: "2",
        distance_unit: "in",
        weight: "8",
        mass_unit: "oz",
      }],
      async: false,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) return false;
  const rates = Array.isArray((data as Record<string, unknown>).rates)
    ? (data as { rates: Array<{ provider?: string }> }).rates
    : [];
  return rates.some((rate) => rate?.provider === "USPS");
}

export async function validateShippingAddressWithShippo(
  addr: ShippingAddressFields,
  shippoKey: string,
  fromAddr?: ShipFromAddress | null,
): Promise<AddressValidationResult> {
  const normalized = normalizeShippingAddress(addr);
  const local_issues = localAddressIssues(normalized);

  if (local_issues.length) {
    return {
      is_valid: false,
      shippo_valid: false,
      accepted_by_fallback: false,
      local_issues,
      messages: local_issues.map((text) => ({ source: "Karry Kraze", text })),
    };
  }

  const name = [normalized.first_name, normalized.last_name].filter(Boolean).join(" ").trim() || "Customer";

  const res = await fetch(`${SHIPPO_BASE}/addresses/`, {
    method: "POST",
    headers: {
      Authorization: `ShippoToken ${shippoKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name,
      street1: normalized.street_address,
      city: normalized.city,
      state: normalized.state,
      zip: normalized.zip,
      country: normalized.country,
      validate: true,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data === "object" ? JSON.stringify(data) : String(data);
    throw new Error(`Shippo address validation failed (${res.status}): ${detail}`);
  }

  const validation = (data as Record<string, unknown>).validation_results as Record<string, unknown> | undefined;
  const shippo_valid = validation?.is_valid === true;
  let is_valid = shippo_valid;
  let accepted_by_fallback = false;
  const messages = mapShippoMessages(validation?.messages);
  const suggested = suggestedFromShippo(data as Record<string, unknown>);

  // Shippo's address checker sometimes returns a city/ZIP error for a real
  // destination. Accept it only when Census confirms the street and USPS rates it.
  if (!is_valid && fromAddr) {
    try {
      const censusOk = await censusConfirmsAddress(normalized);
      const ratesOk = censusOk && await uspsCanRateAddress(normalized, shippoKey, fromAddr);
      if (censusOk && ratesOk) {
        is_valid = true;
        accepted_by_fallback = true;
        messages.push({
          source: "Karry Kraze",
          text: "Shippo could not confirm this street, but the Census address match and USPS rates both succeeded.",
        });
      }
    } catch {
      // Keep the original Shippo validation result if the fallback checks fail.
    }
  }

  return {
    is_valid,
    shippo_valid,
    accepted_by_fallback,
    local_issues: [],
    messages: messages.length
      ? messages
      : is_valid
        ? [{ source: "Shippo", text: "Address validated for shipping." }]
        : [{ source: "Shippo", text: "Address could not be validated for delivery." }],
    suggested,
  };
}

export function formatValidationError(result: AddressValidationResult): string {
  const parts = [...result.local_issues];
  for (const m of result.messages) {
    if (m.text && !parts.includes(m.text)) parts.push(m.text);
  }
  return parts.join(" ") || "Shipping address is not valid.";
}
