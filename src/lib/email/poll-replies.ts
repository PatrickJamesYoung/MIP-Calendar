/**
 * Gmail reply poller for gear and space request threads.
 *
 * Finds messages in the info@ mailbox that belong to threads we started from
 * the portal and saves each new one as an inbound row, so it shows in the
 * request's Emails panel. Matching is by `gmail_thread_id`; a unique index on
 * `gmail_message_id` makes repeat runs safe.
 *
 * The regular run looks back two days. After an outage, pass a longer
 * `sinceDays` to catch up. Only messages in known threads are downloaded, so
 * a long look-back stays cheap.
 *
 * Read-only on the mailbox: nothing is marked read or changed.
 */
import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractBodies,
  gmailGetMessage,
  gmailHeader,
  gmailListMessages,
  isGmailConfigured,
  type GmailMessage,
} from "@/lib/email/gmail-client";

type MessagesTable = "gear_email_messages" | "spaces_email_messages";

export const DEFAULT_SINCE_DAYS = 2;
export const MAX_SINCE_DAYS = 365;
const MAX_MESSAGES = 5000;

/** Reads `?since_days=`; anything unusable falls back to the default. */
export function sinceDaysFrom(url: string): number {
  const n = Number(new URL(url).searchParams.get("since_days"));
  return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_SINCE_DAYS) : DEFAULT_SINCE_DAYS;
}

export interface PollResult {
  ok: boolean;
  error?: string;
  fetched: number;
  matched: number;
  inserted: number;
  skippedNoThread: number;
  skippedDuplicate: number;
  skippedErrors: string[];
  /** True when the look-back held more mail than one run lists. */
  truncated: boolean;
}

export async function pollReplies(
  table: MessagesTable,
  sinceDays: number = DEFAULT_SINCE_DAYS
): Promise<PollResult> {
  const result: PollResult = {
    ok: true,
    fetched: 0,
    matched: 0,
    inserted: 0,
    skippedNoThread: 0,
    skippedDuplicate: 0,
    skippedErrors: [],
    truncated: false,
  };

  if (!isGmailConfigured()) {
    return { ...result, ok: false, error: "gmail-not-configured" };
  }

  // 1. Find candidate message ids
  const list = await gmailListMessages({
    q: `-from:me newer_than:${sinceDays}d`,
    maxResults: MAX_MESSAGES,
  });
  if (!list.ok) return { ...result, ok: false, error: list.error };
  result.truncated = list.truncated;
  if (list.messages.length === 0) return result;

  // 2. Pre-load the set of thread ids we care about so we can skip
  //    unrelated inbox mail without fetching the full message.
  const supabase = createAdminClient();
  const { data: threads, error: threadsErr } = await supabase
    .from(table)
    .select("gmail_thread_id, reservation_id")
    .not("gmail_thread_id", "is", null);
  if (threadsErr) {
    return { ...result, ok: false, error: `db-threads: ${threadsErr.message}` };
  }
  const threadToReservation = new Map<string, string>();
  for (const t of (threads ?? []) as Array<{
    gmail_thread_id: string;
    reservation_id: string | null;
  }>) {
    if (t.gmail_thread_id && t.reservation_id) {
      // If multiple outbounds share a thread, they'll share a
      // reservation too — set() is fine.
      threadToReservation.set(t.gmail_thread_id, t.reservation_id);
    }
  }

  // 3. Pre-load already-seen gmail_message_ids so we can skip without
  //    fetching Gmail again. Cheap: one query, tens of rows tops.
  const { data: existing, error: existingErr } = await supabase
    .from(table)
    .select("gmail_message_id")
    .not("gmail_message_id", "is", null);
  if (existingErr) {
    return {
      ...result,
      ok: false,
      error: `db-existing: ${existingErr.message}`,
    };
  }
  const seen = new Set<string>(
    ((existing ?? []) as Array<{ gmail_message_id: string | null }>)
      .map((r) => r.gmail_message_id)
      .filter((id): id is string => Boolean(id))
  );

  // 4. Fetch + persist each candidate message.
  for (const { id, threadId } of list.messages) {
    if (seen.has(id)) {
      result.skippedDuplicate++;
      continue;
    }
    const reservationId = threadToReservation.get(threadId);
    if (!reservationId) {
      // Not a request thread: normal inbox traffic.
      result.skippedNoThread++;
      continue;
    }
    result.matched++;
    const got = await gmailGetMessage(id);
    if (!got.ok) {
      result.skippedErrors.push(`get ${id}: ${got.error}`);
      continue;
    }
    result.fetched++;

    const insertErr = await persistInbound(supabase, table, got.message, reservationId);
    if (insertErr) {
      result.skippedErrors.push(`persist ${id}: ${insertErr}`);
      continue;
    }
    result.inserted++;
  }

  return result;
}

async function persistInbound(
  supabase: ReturnType<typeof createAdminClient>,
  table: MessagesTable,
  message: GmailMessage,
  reservationId: string
): Promise<string | null> {
  const header = message.payload;
  const fromAddress = gmailHeader(header, "From");
  const toAddress = gmailHeader(header, "To");
  const ccAddress = gmailHeader(header, "Cc") || null;
  const subject = gmailHeader(header, "Subject");
  const inReplyTo = gmailHeader(header, "In-Reply-To") || null;
  const bodies = extractBodies(header);
  const receivedAt = message.internalDate
    ? new Date(Number(message.internalDate)).toISOString()
    : new Date().toISOString();

  const { error } = await supabase.from(table).insert({
    reservation_id: reservationId,
    direction: "inbound",
    transport: "gmail",
    gmail_message_id: message.id,
    gmail_thread_id: message.threadId,
    in_reply_to: inReplyTo,
    from_address: fromAddress,
    to_address: toAddress,
    cc_address: ccAddress,
    reply_to: null,
    subject,
    body_text: bodies.text || message.snippet || "",
    body_html: bodies.html || null,
    template_key: null,
    actor_email: null,
    received_at: receivedAt,
    sent_at: null,
    error: null,
  });
  if (error) {
    // Unique-constraint violation on gmail_message_id is a race with
    // an overlapping cron run — safe to ignore.
    if (error.code === "23505") return null;
    return error.message;
  }
  return null;
}
