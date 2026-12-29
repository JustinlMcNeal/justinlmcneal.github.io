import { buildTrafficQuery, parseTrafficReport, toMetricDate, TRAFFIC_MARKETPLACE, TRAFFIC_REPORT_URL } from "./ebayTrafficReport.ts";

function offsetName(at: Date): string {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", timeZoneName: "longOffset",
  }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "";
  const m = /^GMT([+-]\d{2}):(\d{2})$/.exec(name);
  if (!m) throw new Error("Could not determine Eastern UTC offset");
  return m[1] + ":" + m[2];
}

export function easternBoundary(day: string, end = false): string {
  const d = toMetricDate(day);
  const local = d + (end ? "T23:59:59.999" : "T00:00:00.000");
  const wall = Date.parse(local + "Z");
  let offset = offsetName(new Date(wall));
  for (let i = 0; i < 2; i++) {
    const sign = offset[0] === "-" ? -1 : 1;
    const minutes = sign * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6)));
    offset = offsetName(new Date(wall - minutes * 60000));
  }
  return local + offset;
}

// Date-only traffic reports use Pacific days. Request the Eastern day explicitly.
export function buildTodayTrafficUrl(day: string, listingIds: string[]): string {
  const q = buildTrafficQuery(day, listingIds);
  const range = "[" + easternBoundary(day) + ".." + easternBoundary(day, true) + "]";
  q.filter = q.filter.replace(/date_range:\[[^\]]+\]/, () => "date_range:" + range);
  const qs = Object.keys(q).map((k) => k + "=" + encodeURIComponent(q[k])).join("&");
  return TRAFFIC_REPORT_URL + "?" + qs;
}

export { parseTrafficReport, TRAFFIC_MARKETPLACE };
