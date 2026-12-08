import {
  createLead,
  createNote,
  createTask,
  domainFromEmail,
  firstEmail,
  getLead,
  searchLeadsByEmail,
  updateLeadStatus,
} from "../close";
import { addToBlocklist } from "../instantly";
import type { Env } from "../types";

/**
 * Shared goal: Lead darf in Close + Instantly nicht doppelt angeschrieben werden.
 * - Close: Sperr-Status + Task „Dieser Lead ist gesperrt“
 * - Instantly: Domain (und optional E-Mail) auf die Blocklist
 */
export async function blacklistLeadInCloseAndInstantly(
  env: Env,
  opts: {
    leadId: string;
    assignedTo: string;
    /** If set, write this note (skip for user-authored #blacklist notes). */
    note?: string;
    /** Prefer domain from this email when lead contacts are empty. */
    fallbackEmail?: string;
  }
): Promise<{ domain: string | null }> {
  await updateLeadStatus(env, opts.leadId, env.STATUS_BLOCKLIST_NOTE);

  await createTask(env, {
    leadId: opts.leadId,
    text: "Dieser Lead ist gesperrt",
    assignedTo: opts.assignedTo,
    date: "2050-12-31",
  });

  if (opts.note) {
    await createNote(env, opts.leadId, opts.note);
  }

  const lead = await getLead(env, opts.leadId);
  const email = firstEmail(lead) || opts.fallbackEmail;
  const domain = domainFromEmail(email);

  if (email) {
    try {
      await addToBlocklist(env, email.toLowerCase());
    } catch (err) {
      console.error("addToBlocklist email failed", err);
    }
  }
  if (domain) {
    try {
      await addToBlocklist(env, domain);
    } catch (err) {
      console.error("addToBlocklist domain failed", err);
    }
  }

  return { domain };
}

/** Instantly lead_not_interested → same blacklist effect. */
export async function blacklistFromInstantlyNotInterested(
  env: Env,
  email: string
): Promise<{ ok: true; action: string }> {
  const leads = await searchLeadsByEmail(env, email, 10);

  if (leads.length === 0) {
    const created = await createLead(env, {
      name: email,
      contactName: email,
      email,
      statusId: env.STATUS_BLOCKLIST_NOTE,
    });
    await blacklistLeadInCloseAndInstantly(env, {
      leadId: created.id,
      assignedTo: env.TASK_ASSIGNEE_POLL,
      // "automatisch:" so Close /close webhook does not re-run
      note: "#blacklist (automatisch: Instantly not interested)",
      fallbackEmail: email,
    });
    return { ok: true, action: "blacklisted_created_lead" };
  }

  for (const lead of leads) {
    // Already on note-blacklist status → still ensure Instantly block + task once
    await blacklistLeadInCloseAndInstantly(env, {
      leadId: lead.id,
      assignedTo: env.TASK_ASSIGNEE_POLL,
      note: "#blacklist (automatisch: Instantly not interested)",
      fallbackEmail: email,
    });
  }

  return { ok: true, action: `blacklisted_existing_${leads.length}` };
}
