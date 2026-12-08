import {
  createNote,
  createTask,
  emailMatchesBlocklist,
  searchContactsForBlocklist,
  updateLeadStatus,
} from "../close";
import { listBlocklistEntries } from "../instantly";
import type { Env } from "../types";

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export async function runBlocklistCron(env: Env): Promise<{
  scanned: number;
  recent: number;
  updated: number;
}> {
  const entries = await listBlocklistEntries(env, 100);
  const cutoff = Date.now() - THREE_DAYS_MS;
  let recent = 0;
  let updated = 0;

  const skipStatuses = [
    env.STATUS_BLOCKLIST_POLL,
    env.STATUS_BLOCKLIST_SKIP_A,
    env.STATUS_BLOCKLIST_SKIP_B,
  ];

  for (const entry of entries) {
    const value = entry.bl_value;
    if (!value) continue;

    const created = entry.timestamp_created
      ? Date.parse(entry.timestamp_created)
      : NaN;
    if (!Number.isFinite(created) || created <= cutoff) continue;
    recent += 1;

    const isDomain = Boolean(entry.is_domain);
    const contacts = await searchContactsForBlocklist(
      env,
      value,
      isDomain,
      skipStatuses
    );

    for (const contact of contacts) {
      if (!emailMatchesBlocklist(contact.emails, value, isDomain)) continue;
      if (!contact.lead_id) continue;

      await updateLeadStatus(env, contact.lead_id, env.STATUS_BLOCKLIST_POLL);
      await createNote(
        env,
        contact.lead_id,
        `#blacklist (automatisch: in Instantly geblockt, ${value})`
      );
      await createTask(env, {
        leadId: contact.lead_id,
        text: "Dieser Lead ist gesperrt",
        assignedTo: env.TASK_ASSIGNEE_POLL,
        date: "2050-12-31",
      });
      updated += 1;
    }
  }

  return { scanned: entries.length, recent, updated };
}
