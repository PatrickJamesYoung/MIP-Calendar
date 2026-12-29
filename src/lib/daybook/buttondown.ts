/**
 * Buttondown API client for the Daybook send step.
 *
 * Two calls: create an email (which sends it), and look one up by its
 * subject. The lookup is what lets a retry tell "the last attempt never
 * reached Buttondown" from "it went out and we lost the reply".
 */

const API = "https://api.buttondown.email/v1/emails";
const TIMEOUT_MS = 20_000;

export type ButtondownEmail = { id: string; status: string; absolute_url: string };

export type CreateResult =
  | { outcome: "sent"; email: ButtondownEmail }
  /** Buttondown answered and refused. No email exists; a retry is safe. */
  | { outcome: "rejected"; error: string }
  /** No clear answer. The email may or may not exist; do not resend blind. */
  | { outcome: "unknown"; error: string };

export type FindResult =
  | { ok: true; match: ButtondownEmail | null }
  | { ok: false; error: string };

export interface Buttondown {
  create(args: { subject: string; html: string }): Promise<CreateResult>;
  findBySubject(subject: string): Promise<FindResult>;
}

/**
 * Statuses where Buttondown answered and did not create an email.
 * Anything else that is not a success (5xx, 409 "already exists",
 * timeouts) is treated as unknown.
 */
const REJECTED = new Set([400, 401, 403, 404, 422, 429]);

/** A draft or deleted email was never sent to anyone. */
const NOT_SENT = new Set(["draft", "deleted"]);

type Fetch = typeof fetch;

export function buttondownClient(
  key: string | undefined = process.env.BUTTONDOWN_API_KEY,
  fetchImpl: Fetch = fetch,
): Buttondown {
  const headers = { "Content-Type": "application/json", Authorization: `Token ${key}` };

  return {
    async create({ subject, html }) {
      // Nothing has been attempted, so this is safe to retry.
      if (!key) return { outcome: "rejected", error: "missing_BUTTONDOWN_API_KEY" };
      let r: Response;
      try {
        r = await fetchImpl(API, {
          method: "POST",
          headers: {
            ...headers,
            // Buttondown requires this acknowledgement before an API key may
            // create emails with status 'about_to_send' (i.e. real sends).
            "X-Buttondown-Live-Dangerously": "true",
          },
          body: JSON.stringify({ subject, body: html, email_type: "public", status: "about_to_send" }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (e) {
        return { outcome: "unknown", error: `no_response:${(e as Error).message}` };
      }
      if (!r.ok) {
        const text = (await r.text().catch(() => "")).slice(0, 400);
        return { outcome: REJECTED.has(r.status) ? "rejected" : "unknown", error: `${r.status}:${text}` };
      }
      const j = (await r.json().catch(() => null)) as Partial<ButtondownEmail> | null;
      if (!j?.id) return { outcome: "unknown", error: "accepted_without_id" };
      return {
        outcome: "sent",
        email: { id: j.id, status: j.status ?? "about_to_send", absolute_url: j.absolute_url ?? "" },
      };
    },

    async findBySubject(subject) {
      if (!key) return { ok: false, error: "missing_BUTTONDOWN_API_KEY" };
      // Buttondown's filter is "subject contains". Search on the part after
      // the dash (the date, plain ASCII) and compare the full subject here.
      const needle = subject.split("—").pop()?.trim() || subject;
      const url = `${API}?${new URLSearchParams({ subject: needle, excluded_fields: "body", ordering: "-creation_date" })}`;
      try {
        const r = await fetchImpl(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!r.ok) return { ok: false, error: `${r.status}:${(await r.text().catch(() => "")).slice(0, 200)}` };
        const j = (await r.json()) as { results?: Partial<ButtondownEmail & { subject: string }>[]; next?: string | null };
        if (!Array.isArray(j.results)) return { ok: false, error: "unexpected_response" };
        const hit = j.results.find(
          (e) => e.id && e.subject?.trim() === subject.trim() && !NOT_SENT.has(e.status ?? ""),
        );
        if (hit) {
          return { ok: true, match: { id: hit.id as string, status: hit.status ?? "", absolute_url: hit.absolute_url ?? "" } };
        }
        // More results than one page and no match in it: cannot rule it out.
        if (j.next) return { ok: false, error: "too_many_results" };
        return { ok: true, match: null };
      } catch (e) {
        return { ok: false, error: `no_response:${(e as Error).message}` };
      }
    },
  };
}
