import type { Env, InstantlyBlocklistEntry } from "./types";

/** Instantly `lt_interest_status`: -1 = Not Interested. */
export const INSTANTLY_NOT_INTERESTED = -1;

export interface InstantlyLead {
  id?: string;
  email?: string;
  lt_interest_status?: number | null;
}

const INSTANTLY_BASE = "https://api.instantly.ai/api/v2";

async function instantlyFetch(
  env: Env,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${env.INSTANTLY_API_KEY}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`${INSTANTLY_BASE}${path}`, { ...init, headers });
}

export async function listBlocklistEntries(
  env: Env,
  limit = 100
): Promise<InstantlyBlocklistEntry[]> {
  const res = await instantlyFetch(
    env,
    `/block-lists-entries?limit=${limit}`,
    { method: "GET" }
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Instantly listBlocklist failed ${res.status}: ${text}`);
  }
  const json = (await res.json()) as { items?: InstantlyBlocklistEntry[] };
  return json.items ?? [];
}

/** Block an email address or domain in Instantly (same API). */
export async function addToBlocklist(
  env: Env,
  value: string
): Promise<void> {
  const res = await instantlyFetch(env, "/block-lists-entries", {
    method: "POST",
    body: JSON.stringify({ bl_value: value }),
  });
  // 409 / already exists → ignore (same spirit as Make onerror Ignore)
  if (res.ok || res.status === 409) return;
  const text = await res.text();
  if (res.status === 400 && /already|exist/i.test(text)) return;
  throw new Error(`Instantly addToBlocklist failed ${res.status}: ${text}`);
}

export const addDomainToBlocklist = addToBlocklist;

/** Exact email match. Empty list if Instantly has no lead yet. */
export async function listLeadsByEmail(
  env: Env,
  email: string
): Promise<InstantlyLead[]> {
  const res = await instantlyFetch(env, "/leads/list", {
    method: "POST",
    body: JSON.stringify({ contacts: [email], limit: 10 }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Instantly listLeads failed ${res.status}: ${text}`);
  }
  const json = (await res.json()) as { items?: InstantlyLead[] };
  return json.items ?? [];
}
