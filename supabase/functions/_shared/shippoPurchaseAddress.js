function text(value) {
  return String(value ?? "").trim();
}

export function recipientAddressForLabel(order, validation) {
  const suggested = validation?.suggested || {};
  return {
    name: `${text(order?.first_name)} ${text(order?.last_name)}`.trim(),
    street1: text(suggested.street_address) || text(order?.street_address),
    city: text(suggested.city) || text(order?.city),
    state: text(suggested.state) || text(order?.state),
    zip: text(suggested.zip) || text(order?.zip),
    country: text(suggested.country) || text(order?.country) || "US",
    phone: text(order?.phone_number),
    email: text(order?.email),
  };
}

export function shippoPurchaseExtras(validation) {
  if (validation?.accepted_by_fallback === true && validation?.shippo_valid !== true) {
    return { bypass_address_validation: true };
  }
  return null;
}
