export interface Env {
  CLOSE_API_KEY: string;
  INSTANTLY_API_KEY: string;
  WEBHOOK_SECRET?: string;
  CLOSE_WEBHOOK_SECRET?: string;

  BLOCKLIST_CRON: string;

  STATUS_DATENBANK: string;
  STATUS_KALT: string;
  STATUS_CLICK_FROM_A: string;
  STATUS_CLICK_FROM_B: string;
  STATUS_CLICK_TO: string;
  STATUS_BLOCKLIST_POLL: string;
  STATUS_BLOCKLIST_SKIP_A: string;
  STATUS_BLOCKLIST_SKIP_B: string;
  STATUS_BLOCKLIST_NOTE: string;

  CUSTOM_FIELD_CAMPAIGN: string;
  TASK_ASSIGNEE_POLL: string;
}

export type InstantlyEventType =
  | "reply_received"
  | "email_opened"
  | "email_link_clicked"
  | string;

export interface InstantlyWebhookPayload {
  event_type?: InstantlyEventType;
  lead_email?: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
  campaign_name?: string;
  phone?: string;
  phoneNumber?: string;
  location?: string;
  [key: string]: unknown;
}

export interface CloseLead {
  id: string;
  name?: string;
  status_id?: string;
  contacts?: CloseContact[];
}

export interface CloseContact {
  id: string;
  name?: string;
  emails?: Array<{ email?: string; type?: string }>;
  phones?: Array<{ phone?: string; type?: string }>;
  lead_id?: string;
}

export interface CloseNoteEvent {
  event?: {
    action?: string;
    object_type?: string;
    data?: {
      id?: string;
      note?: string;
      note_html?: string;
      lead_id?: string;
      user_id?: string;
      [key: string]: unknown;
    };
  };
}

export interface InstantlyBlocklistEntry {
  id?: string;
  bl_value?: string;
  is_domain?: boolean;
  timestamp_created?: string;
}
