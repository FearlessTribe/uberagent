import { blacklistLeadInCloseAndInstantly } from "./blacklist";
import type { CloseNoteEvent, Env } from "../types";

/**
 * Close → Instantly: note containing #blacklist or #nomail.
 * Skips notes written by automation ("automatisch:") to avoid loops.
 */
export async function handleCloseNote(
  env: Env,
  body: CloseNoteEvent
): Promise<{ ok: true; action: string } | { ok: false; reason: string }> {
  const data = body.event?.data;
  if (!data) return { ok: false, reason: "missing event.data" };

  const note = String(data.note ?? data.note_html ?? "");
  const isBlacklist = note.includes("#blacklist");
  const isNomail = note.includes("#nomail");
  if (!isBlacklist && !isNomail) {
    return { ok: true, action: "ignored_no_tag" };
  }

  if (note.includes("automatisch:")) {
    return { ok: true, action: "ignored_automatic_note" };
  }

  const leadId = data.lead_id;
  if (!leadId) return { ok: false, reason: "missing lead_id" };

  const assignee = data.user_id || env.TASK_ASSIGNEE_POLL;
  await blacklistLeadInCloseAndInstantly(env, {
    leadId,
    assignedTo: assignee,
    // User already wrote the note — don't duplicate it
  });

  return {
    ok: true,
    action: isBlacklist ? "blacklist_from_note" : "nomail_from_note",
  };
}
