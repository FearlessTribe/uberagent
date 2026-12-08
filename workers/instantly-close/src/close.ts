import type { CloseContact, CloseLead, Env } from "./types";

const CLOSE_BASE = "https://api.close.com/api/v1";

function authHeader(apiKey: string): string {
  // Close: API key as Basic username, empty password
  return `Basic ${btoa(`${apiKey}:`)}`;
}

async function closeFetch(
  env: Env,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", authHeader(env.CLOSE_API_KEY));
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`${CLOSE_BASE}${path}`, { ...init, headers });
}

export async function searchLeadsByEmail(
  env: Env,
  email: string,
  limit = 10
): Promise<CloseLead[]> {
  // Close advanced search: contacts with matching email
  const body = {
    query: {
      type: "and",
      queries: [
        { type: "object_type", object_type: "lead" },
        {
          type: "has_related",
          this_object_type: "lead",
          related_object_type: "contact",
          related_query: {
            type: "has_related",
            this_object_type: "contact",
            related_object_type: "contact_email",
            related_query: {
              type: "field_condition",
              field: {
                type: "regular_field",
                object_type: "contact_email",
                field_name: "email",
              },
              condition: { type: "text", mode: "phrase", value: email },
            },
          },
        },
      ],
    },
    _fields: {
      lead: ["id", "name", "status_id", "contacts"],
      contact: ["id", "name", "emails", "phones", "lead_id"],
    },
    _limit: limit,
  };

  const res = await closeFetch(env, "/data/search/", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Close search failed ${res.status}: ${text}`);
  }
  const json = (await res.json()) as { data?: CloseLead[] };
  return json.data ?? [];
}

/** Search contacts by email or domain (@domain), excluding certain lead statuses. */
export async function searchContactsForBlocklist(
  env: Env,
  blValue: string,
  isDomain: boolean,
  skipStatusIds: string[]
): Promise<Array<{ id: string; lead_id: string; emails?: Array<{ email?: string }> }>> {
  const body = {
    query: {
      type: "and",
      queries: [
        { type: "object_type", object_type: "contact" },
        {
          type: "has_related",
          this_object_type: "contact",
          related_object_type: "contact_email",
          related_query: {
            type: "field_condition",
            field: {
              type: "regular_field",
              object_type: "contact_email",
              field_name: "email",
            },
            condition: {
              type: "text",
              mode: "phrase",
              value: isDomain ? `@${blValue}` : blValue,
            },
          },
        },
        {
          type: "has_related",
          this_object_type: "contact",
          related_object_type: "lead",
          related_query: {
            type: "field_condition",
            negate: true,
            field: {
              type: "regular_field",
              object_type: "lead",
              field_name: "status_id",
            },
            condition: { type: "term", values: skipStatusIds },
          },
        },
      ],
    },
    _fields: {
      contact: ["id", "lead_id", "emails"],
    },
    _limit: 50,
  };

  const res = await closeFetch(env, "/data/search/", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Close blocklist search failed ${res.status}: ${text}`);
  }
  const json = (await res.json()) as {
    data?: Array<{ id: string; lead_id: string; emails?: Array<{ email?: string }> }>;
  };
  return json.data ?? [];
}

export async function createLead(
  env: Env,
  opts: {
    name: string;
    contactName: string;
    email: string;
    statusId?: string;
  }
): Promise<CloseLead> {
  const body: Record<string, unknown> = {
    name: opts.name,
    contacts: [
      {
        name: opts.contactName,
        emails: [{ type: "direct", email: opts.email }],
      },
    ],
  };
  if (opts.statusId) body.status_id = opts.statusId;

  const res = await closeFetch(env, "/lead/", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Close createLead failed ${res.status}: ${text}`);
  }
  return (await res.json()) as CloseLead;
}

export async function updateLeadStatus(
  env: Env,
  leadId: string,
  statusId: string
): Promise<void> {
  const res = await closeFetch(env, `/lead/${leadId}/`, {
    method: "PUT",
    body: JSON.stringify({ status_id: statusId }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Close updateLeadStatus failed ${res.status}: ${text}`);
  }
}

export async function createNote(
  env: Env,
  leadId: string,
  note: string
): Promise<void> {
  if (!note) return;
  const res = await closeFetch(env, "/activity/note/", {
    method: "POST",
    body: JSON.stringify({ lead_id: leadId, note }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Close createNote failed ${res.status}: ${text}`);
  }
}

export async function createTask(
  env: Env,
  opts: {
    leadId: string;
    text: string;
    assignedTo: string;
    date?: string;
  }
): Promise<void> {
  const res = await closeFetch(env, "/task/", {
    method: "POST",
    body: JSON.stringify({
      lead_id: opts.leadId,
      text: opts.text,
      assigned_to: opts.assignedTo,
      date: opts.date ?? "2050-12-31",
      is_dateless: false,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Close createTask failed ${res.status}: ${text}`);
  }
}

export async function updateContactPhone(
  env: Env,
  contactId: string,
  phone: string
): Promise<void> {
  const res = await closeFetch(env, `/contact/${contactId}/`, {
    method: "PUT",
    body: JSON.stringify({
      phones: [{ type: "office", phone }],
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Close updateContactPhone failed ${res.status}: ${text}`);
  }
}

export async function setCampaignCustomField(
  env: Env,
  leadId: string,
  fieldId: string,
  value: string
): Promise<void> {
  const res = await closeFetch(env, `/lead/${leadId}/`, {
    method: "PUT",
    body: JSON.stringify({
      [`custom.${fieldId}`]: value,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Close setCampaignCustomField failed ${res.status}: ${text}`);
  }
}

export async function getLead(env: Env, leadId: string): Promise<CloseLead> {
  const res = await closeFetch(env, `/lead/${leadId}/`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Close getLead failed ${res.status}: ${text}`);
  }
  return (await res.json()) as CloseLead;
}

export function firstContact(lead: CloseLead): CloseContact | undefined {
  return lead.contacts?.[0];
}

export function firstEmail(lead: CloseLead): string | undefined {
  const contact = firstContact(lead);
  return contact?.emails?.[0]?.email;
}

export function domainFromEmail(email: string | undefined): string | null {
  if (!email || !email.includes("@")) return null;
  return email.split("@")[1]?.toLowerCase() || null;
}

/** Filter contacts whose emails really contain the blocked value (Make filter). */
export function emailMatchesBlocklist(
  emails: Array<{ email?: string }> | undefined,
  blValue: string,
  isDomain: boolean
): boolean {
  const joined = (emails ?? [])
    .map((e) => (e.email ?? "").toLowerCase())
    .join(";");
  const needle = `${isDomain ? "@" : ""}${blValue.toLowerCase()};`;
  return `${joined};`.includes(needle);
}
