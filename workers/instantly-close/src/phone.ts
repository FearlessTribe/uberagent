/**
 * Phone normalization from Make scenarios (Reply / Open, new leads only).
 * - strip apostrophes, trim
 * - keep if starts with +
 * - 00… → +…
 * - 0… → country from email TLD (.ch/.de/.at) or DE PLZ in location
 */
export function normalizePhone(
  raw: string | undefined | null,
  leadEmail: string | undefined,
  location: string | undefined
): string | null {
  if (!raw) return null;
  const tel = raw.replace(/'/g, "").trim();
  if (!tel) return null;

  if (tel.startsWith("+")) return tel;
  if (tel.startsWith("00")) return `+${tel.slice(2)}`;

  if (tel.startsWith("0")) {
    const prefix = countryPrefix(leadEmail, location);
    if (!prefix) return null;
    return `${prefix}${tel.slice(1)}`;
  }

  return null;
}

function countryPrefix(
  leadEmail: string | undefined,
  location: string | undefined
): string | null {
  const tld = (leadEmail ?? "").split(".").pop()?.toLowerCase() ?? "";
  if (tld === "ch") return "+41";
  if (tld === "de") return "+49";
  if (tld === "at") return "+43";

  // Make: if location matches German PLZ pattern [78]xxxx → +49
  const loc = location ?? "--";
  if (/(?:^|[^0-9])[78][0-9]{4}(?:[^0-9]|$)/.test(loc)) return "+49";
  return null;
}
