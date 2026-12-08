import {
  createLead,
  createNote,
  firstContact,
  searchLeadsByEmail,
  setCampaignCustomField,
  updateContactPhone,
  updateLeadStatus,
} from "../close";
import {
  INSTANTLY_NOT_INTERESTED,
  listLeadsByEmail,
} from "../instantly";
import { normalizePhone } from "../phone";
import type { Env, InstantlyWebhookPayload } from "../types";
import { blacklistFromInstantlyNotInterested } from "./blacklist";

function isBlockedInClose(env: Env, statusId?: string): boolean {
  if (!statusId) return false;
  return (
    statusId === env.STATUS_BLOCKLIST_NOTE ||
    statusId === env.STATUS_BLOCKLIST_POLL
  );
}

/** Reply + Not Interested is not a warm lead. Label may sit on the payload or on the Instantly lead. */
async function replyIsNotInterested(
  env: Env,
  email: string,
  payload: InstantlyWebhookPayload
): Promise<boolean> {
  const raw = payload.lt_interest_status ?? payload.interest_status;
  if (raw === INSTANTLY_NOT_INTERESTED || raw === String(INSTANTLY_NOT_INTERESTED)) {
    return true;
  }
  try {
    const leads = await listLeadsByEmail(env, email);
    return leads.some((lead) => lead.lt_interest_status === INSTANTLY_NOT_INTERESTED);
  } catch (err) {
    console.error("instantly interest lookup failed", err);
    return false;
  }
}

export async function handleInstantlyEvent(
  env: Env,
  payload: InstantlyWebhookPayload
): Promise<{ ok: true; action: string } | { ok: false; reason: string }> {
  const eventType = payload.event_type ?? "";
  const email = (payload.lead_email ?? "").trim();

  if (!email) return { ok: false, reason: "missing lead_email" };
  if (email.toLowerCase().includes("fake-linkedin")) {
    return { ok: true, action: "ignored_fake_linkedin" };
  }

  // Blacklist: Close sperren + Instantly blocken (kein Doppelanschreiben)
  if (eventType === "lead_not_interested") {
    return blacklistFromInstantlyNotInterested(env, email);
  }

  if (
    eventType !== "reply_received" &&
    eventType !== "email_opened" &&
    eventType !== "email_link_clicked"
  ) {
    return { ok: true, action: `ignored_event_${eventType || "unknown"}` };
  }

  // Not interested is out. Do not create a warm reply (Kalt / #coldmailingreply).
  if (eventType === "reply_received" && (await replyIsNotInterested(env, email, payload))) {
    const blocked = await blacklistFromInstantlyNotInterested(env, email);
    return { ok: true, action: `reply_not_interested_${blocked.action}` };
  }

  const leads = await searchLeadsByEmail(env, email, 10);
  const noteText =
    eventType === "reply_received"
      ? "#coldmailingreply"
      : eventType === "email_opened"
        ? "#coldmailingopen"
        : "#coldmailingclick";

  if (leads.length > 0) {
    let touched = 0;
    for (const lead of leads) {
      // Reply after a block must not drop them back into the warm-reply queue.
      if (eventType === "reply_received" && isBlockedInClose(env, lead.status_id)) {
        continue;
      }
      touched += 1;
      // Click: note only when lead exists (Make always had note text on exist path)
      await createNote(env, lead.id, noteText);

      if (eventType === "reply_received" || eventType === "email_opened") {
        if (lead.status_id === env.STATUS_DATENBANK) {
          await updateLeadStatus(env, lead.id, env.STATUS_KALT);
        }
      } else if (eventType === "email_link_clicked") {
        if (
          lead.status_id === env.STATUS_CLICK_FROM_A ||
          lead.status_id === env.STATUS_CLICK_FROM_B
        ) {
          await updateLeadStatus(env, lead.id, env.STATUS_CLICK_TO);
        }
      }
    }
    if (touched === 0) {
      return { ok: true, action: "skipped_reply_blocked" };
    }
    return { ok: true, action: `updated_existing_${touched}` };
  }

  // Lead does not exist → create
  const name =
    (payload.companyName && String(payload.companyName).trim()) || email;
  const contactName = `${payload.firstName ?? ""} ${payload.lastName ?? ""}`.trim();

  const statusId =
    eventType === "reply_received" ? env.STATUS_KALT : undefined;

  const created = await createLead(env, {
    name,
    contactName: contactName || email,
    email,
    statusId,
  });

  // Make Klick export: note mapper on create path had no note text → skip
  if (eventType !== "email_link_clicked") {
    await createNote(env, created.id, noteText);
  }

  // Phone + campaign only for new Reply / Open
  if (eventType === "reply_received" || eventType === "email_opened") {
    const rawPhone =
      (payload.phone as string | undefined) ||
      (payload.phoneNumber as string | undefined);
    const normalized = normalizePhone(
      rawPhone,
      email,
      payload.location as string | undefined
    );
    if (normalized) {
      const contact = firstContact(created);
      if (contact?.id) {
        try {
          await updateContactPhone(env, contact.id, normalized);
        } catch {
          // Make: onerror Ignore
        }
      }
    }

    const campaign = payload.campaign_name;
    if (campaign) {
      try {
        await setCampaignCustomField(
          env,
          created.id,
          env.CUSTOM_FIELD_CAMPAIGN,
          String(campaign)
        );
      } catch {
        // Make: onerror Ignore
      }
    }
  }

  return { ok: true, action: "created_lead" };
}
