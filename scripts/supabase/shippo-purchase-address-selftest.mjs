import {
  recipientAddressForLabel,
  shippoPurchaseExtras,
} from "../../supabase/functions/_shared/shippoPurchaseAddress.js";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const order = {
  first_name: "Kris",
  last_name: "H. Parks",
  street_address: "404 highland ave",
  city: "Emlenton",
  state: "PA",
  zip: "16373",
  country: "US",
  phone_number: null,
  email: "",
};

const fallback = {
  is_valid: true,
  shippo_valid: false,
  accepted_by_fallback: true,
  suggested: {
    street_address: "404 HIGHLAND AVE",
    city: "EMLENTON",
    state: "PA",
    zip: "16373",
    country: "US",
  },
};

const native = {
  is_valid: true,
  shippo_valid: true,
  accepted_by_fallback: false,
  suggested: {
    street_address: "1 W Main St",
    city: "Hampton",
    state: "GA",
    zip: "30228-2190",
    country: "US",
  },
};

const fallbackTo = recipientAddressForLabel(order, fallback);
assert(fallbackTo.street1 === "404 HIGHLAND AVE", "fallback purchase uses Shippo's suggested street");
assert(fallbackTo.city === "EMLENTON", "fallback purchase uses Shippo's suggested city");
assert(fallbackTo.name === "Kris H. Parks", "recipient name stays the order name");

const nativeTo = recipientAddressForLabel(order, native);
assert(nativeTo.street1 === "1 W Main St", "native Shippo validation still prefers the suggested street");
assert(nativeTo.zip === "30228-2190", "native Shippo validation keeps ZIP+4");

const fallbackExtras = shippoPurchaseExtras(fallback);
assert(
  fallbackExtras?.bypass_address_validation === true,
  "Shippo purchase bypasses carrier validation only after the Census/USPS fallback",
);

const nativeExtras = shippoPurchaseExtras(native);
assert(nativeExtras == null, "addresses Shippo itself validated do not bypass carrier validation");

const missing = shippoPurchaseExtras({ is_valid: true });
assert(missing == null, "missing fallback flags do not bypass carrier validation");

console.log("shippo-purchase-address-selftest ok");
