/**
 * The send step's rules: at most one email per (date, edition), and a
 * failed attempt never blocks a retry unless it might have gone out.
 * The store and Buttondown are in-memory fakes; no network, no database.
 */
import { describe, expect, it } from "vitest";
import { buttondownClient, type Buttondown, type ButtondownEmail, type CreateResult, type FindResult } from "@/lib/daybook/buttondown";
import { CLAIM_GRACE_MS, sendPreflight, sendRun, type Claim, type SendRun, type SendStore } from "@/lib/daybook/send";

const DATE = "2026-12-29";
const SUBJECT = "DC Daybook — Tuesday, December 29, 2026";
const T0 = Date.parse("2026-12-29T11:15:00Z");

type RunRow = SendRun & { error: string | null };

/** In-memory stand-in for the three tables, with the UNIQUE (date, edition) rule. */
function fakeDb(runIds: string[] = ["run-1"]) {
  const runs = new Map<string, RunRow>(
    runIds.map((id) => [id, { id, publication_date: DATE, edition: "daybook", status: "rendered", error: null }]),
  );
  const claims: (Claim & { publication_date: string; edition: string })[] = [];
  let clock = T0;
  let seq = 0;
  const store: SendStore = {
    getRun: async (id) => runs.get(id) ?? null,
    getDraft: async () => ({ subject: SUBJECT, rendered_html: "<p>issue</p>", passed: true }),
    claim: async (run) => {
      if (claims.some((c) => c.publication_date === run.publication_date && c.edition === run.edition)) return null;
      const c = {
        id: `claim-${++seq}`, run_id: run.id, buttondown_email_id: null, archive_url: null,
        claimed_at: new Date(clock).toISOString(), publication_date: run.publication_date, edition: run.edition,
      };
      claims.push(c);
      return { ...c };
    },
    getClaim: async (d, e) => {
      const c = claims.find((x) => x.publication_date === d && x.edition === e);
      return c ? { ...c } : null;
    },
    takeOver: async (claim, run_id, claimedBefore) => {
      const c = claims.find((x) => x.id === claim.id);
      if (!c || c.buttondown_email_id || c.run_id !== claim.run_id || !(c.claimed_at < claimedBefore)) return false;
      c.run_id = run_id;
      c.claimed_at = new Date(clock).toISOString();
      return true;
    },
    release: async (id) => {
      const i = claims.findIndex((x) => x.id === id && !x.buttondown_email_id);
      if (i >= 0) claims.splice(i, 1);
    },
    recordEmail: async (id, email) => {
      const c = claims.find((x) => x.id === id);
      if (!c) throw new Error("claim row not found");
      c.buttondown_email_id = email.id;
      c.archive_url = email.absolute_url;
    },
    markRun: async (id, status, error) => {
      const r = runs.get(id);
      if (r) { r.status = status; r.error = error; }
    },
  };
  return { store, runs, claims, now: () => clock, advance: (ms: number) => { clock += ms; } };
}

/** Fake Buttondown: a list of emails it "has", and a scripted reply to create. */
function fakeButtondown(opts: { create?: CreateResult | "create"; lookupDown?: boolean } = {}) {
  const emails: (ButtondownEmail & { subject: string })[] = [];
  const state = { creates: 0, lookupDown: opts.lookupDown ?? false, create: opts.create ?? ("create" as CreateResult | "create") };
  const api: Buttondown = {
    create: async ({ subject }) => {
      state.creates++;
      if (state.create !== "create") return state.create;
      const email = { id: `em-${emails.length + 1}`, status: "about_to_send", absolute_url: `https://buttondown.com/x/archive/${emails.length + 1}/` };
      emails.push({ ...email, subject });
      return { outcome: "sent", email };
    },
    findBySubject: async (subject): Promise<FindResult> => {
      if (state.lookupDown) return { ok: false, error: "503:down" };
      const hit = emails.find((e) => e.subject === subject);
      return { ok: true, match: hit ? { id: hit.id, status: hit.status, absolute_url: hit.absolute_url } : null };
    },
  };
  return { api, emails, state };
}

describe("sending an issue", () => {
  it("sends once and records the email", async () => {
    const db = fakeDb();
    const bd = fakeButtondown();
    const res = await sendRun("run-1", db.store, bd.api, db.now);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, archive_url: "https://buttondown.com/x/archive/1/" });
    expect(bd.state.creates).toBe(1);
    expect(db.claims[0]).toMatchObject({ run_id: "run-1", buttondown_email_id: "em-1" });
    expect(db.runs.get("run-1")?.status).toBe("sent");
  });

  it("refuses a second send for the same date and edition", async () => {
    const db = fakeDb(["run-1", "run-2"]);
    const bd = fakeButtondown();
    await sendRun("run-1", db.store, bd.api, db.now);
    const res = await sendRun("run-2", db.store, bd.api, db.now);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: "already_sent", archive_url: "https://buttondown.com/x/archive/1/" });
    expect(bd.state.creates).toBe(1);
  });

  it("refuses a run that is not rendered or did not pass validation", async () => {
    const db = fakeDb();
    const bd = fakeButtondown();
    db.runs.get("run-1")!.status = "blocked";
    expect((await sendRun("run-1", db.store, bd.api, db.now)).body).toMatchObject({ error: "not_rendered" });
    db.runs.get("run-1")!.status = "rendered";
    const failing: SendStore = { ...db.store, getDraft: async () => ({ subject: SUBJECT, rendered_html: "", passed: false }) };
    expect((await sendRun("run-1", failing, bd.api, db.now)).body).toMatchObject({ error: "validation_not_passed" });
    expect(db.claims).toHaveLength(0);
    expect(bd.state.creates).toBe(0);
  });
});

describe("when Buttondown refuses the email", () => {
  it("frees the slot so the next run can send straight away", async () => {
    const db = fakeDb(["run-1", "run-2"]);
    const bd = fakeButtondown({ create: { outcome: "rejected", error: "400:sending_requires_confirmation" } });
    const first = await sendRun("run-1", db.store, bd.api, db.now);
    expect(first.status).toBe(502);
    expect(first.body).toMatchObject({ error: "buttondown_failed", nothing_sent: true });
    expect(db.claims).toHaveLength(0);
    expect(db.runs.get("run-1")).toMatchObject({ status: "failed", error: "buttondown_send_failed:400:sending_requires_confirmation" });

    bd.state.create = "create"; // the problem is fixed
    const second = await sendRun("run-2", db.store, bd.api, db.now);
    expect(second.status).toBe(200);
    expect(bd.emails).toHaveLength(1);
    expect(db.claims[0]).toMatchObject({ run_id: "run-2", buttondown_email_id: "em-1" });
  });
});

describe("when the outcome of a send is unknown", () => {
  const timeout: CreateResult = { outcome: "unknown", error: "no_response:timeout" };

  it("keeps the slot and reports that it cannot tell", async () => {
    const db = fakeDb();
    const bd = fakeButtondown({ create: timeout });
    const res = await sendRun("run-1", db.store, bd.api, db.now);
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ error: "buttondown_unconfirmed", nothing_sent: "unknown" });
    expect(db.claims).toHaveLength(1);
    expect(db.runs.get("run-1")?.error).toBe("buttondown_send_unconfirmed:no_response:timeout");
  });

  it("records the email instead of resending when it did go out", async () => {
    const db = fakeDb(["run-1", "run-2"]);
    const bd = fakeButtondown({ create: timeout });
    await sendRun("run-1", db.store, bd.api, db.now);
    // Buttondown did create it; only the reply was lost.
    bd.emails.push({ id: "em-lost", status: "sent", absolute_url: "https://buttondown.com/x/archive/lost/", subject: SUBJECT });
    bd.state.create = "create";

    const res = await sendRun("run-2", db.store, bd.api, db.now);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, reconciled: true, nothing_sent: true, archive_url: "https://buttondown.com/x/archive/lost/" });
    expect(bd.state.creates).toBe(1); // only the original attempt
    expect(db.claims[0]).toMatchObject({ run_id: "run-1", buttondown_email_id: "em-lost" });
    expect(db.runs.get("run-1")).toMatchObject({ status: "sent", error: null });
    expect(db.runs.get("run-2")?.status).toBe("rendered");
  });

  it("makes a retry wait while the earlier attempt could still be in flight", async () => {
    const db = fakeDb(["run-1", "run-2"]);
    const bd = fakeButtondown({ create: timeout });
    await sendRun("run-1", db.store, bd.api, db.now);
    bd.state.create = "create";
    db.advance(CLAIM_GRACE_MS - 120_000);
    const res = await sendRun("run-2", db.store, bd.api, db.now);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: "previous_attempt_unconfirmed", claimed_by_run: "run-1", retry_after_seconds: 120 });
    expect(bd.state.creates).toBe(1);
    expect(db.runs.get("run-2")?.status).toBe("rendered");
  });

  it("lets a retry send once the wait is over and Buttondown still has nothing", async () => {
    const db = fakeDb(["run-1", "run-2"]);
    const bd = fakeButtondown({ create: timeout });
    await sendRun("run-1", db.store, bd.api, db.now);
    bd.state.create = "create";
    db.advance(CLAIM_GRACE_MS + 1000);
    const res = await sendRun("run-2", db.store, bd.api, db.now);
    expect(res.status).toBe(200);
    expect(bd.emails).toHaveLength(1);
    expect(db.claims).toHaveLength(1);
    expect(db.claims[0]).toMatchObject({ run_id: "run-2", buttondown_email_id: "em-1" });
    expect(db.runs.get("run-2")?.status).toBe("sent");
  });

  it("lets only one of two retries take the slot over", async () => {
    const db = fakeDb(["run-1", "run-2", "run-3"]);
    const bd = fakeButtondown({ create: timeout });
    await sendRun("run-1", db.store, bd.api, db.now);
    bd.state.create = "create";
    db.advance(CLAIM_GRACE_MS + 1000);
    // Both read the same stale claim before either writes.
    const stale = await db.store.getClaim(DATE, "daybook");
    const racing: SendStore = { ...db.store, claim: async () => null, getClaim: async () => stale };
    const results = await Promise.all([
      sendRun("run-2", racing, bd.api, db.now),
      sendRun("run-3", racing, bd.api, db.now),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(bd.emails).toHaveLength(1);
  });

  it("recovers when the email went out but saving the record failed", async () => {
    const db = fakeDb(["run-1", "run-2"]);
    const bd = fakeButtondown();
    const broken: SendStore = { ...db.store, recordEmail: async () => { throw new Error("recordEmail: connection lost"); } };
    await expect(sendRun("run-1", broken, bd.api, db.now)).rejects.toThrow("connection lost");
    expect(bd.emails).toHaveLength(1);
    expect(db.claims[0].buttondown_email_id).toBeNull();

    const res = await sendRun("run-2", db.store, bd.api, db.now);
    expect(res.body).toMatchObject({ ok: true, reconciled: true });
    expect(bd.state.creates).toBe(1);
    expect(db.claims[0].buttondown_email_id).toBe("em-1");
  });
});

describe("when Buttondown cannot be asked", () => {
  it("sends nothing and leaves no claim behind on a first attempt", async () => {
    const db = fakeDb();
    const bd = fakeButtondown({ lookupDown: true });
    const res = await sendRun("run-1", db.store, bd.api, db.now);
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ error: "buttondown_lookup_failed", nothing_sent: true });
    expect(bd.state.creates).toBe(0);
    expect(db.claims).toHaveLength(0);
    expect(db.runs.get("run-1")?.status).toBe("failed");
  });

  it("does not take over an unconfirmed claim, however old", async () => {
    const db = fakeDb(["run-1", "run-2"]);
    const bd = fakeButtondown({ create: { outcome: "unknown", error: "502:bad gateway" } });
    await sendRun("run-1", db.store, bd.api, db.now);
    bd.state.lookupDown = true;
    bd.state.create = "create";
    db.advance(CLAIM_GRACE_MS * 10);
    const res = await sendRun("run-2", db.store, bd.api, db.now);
    expect(res.status).toBe(503);
    expect(bd.state.creates).toBe(1);
    expect(db.claims[0]).toMatchObject({ run_id: "run-1", buttondown_email_id: null });
  });
});

describe("an issue that already exists at Buttondown", () => {
  it("is recorded, not sent again, even with no claim on file (e.g. sent by hand)", async () => {
    const db = fakeDb();
    const bd = fakeButtondown();
    bd.emails.push({ id: "em-manual", status: "sent", absolute_url: "https://buttondown.com/x/archive/manual/", subject: SUBJECT });
    const res = await sendRun("run-1", db.store, bd.api, db.now);
    expect(res.body).toMatchObject({ ok: true, reconciled: true, nothing_sent: true });
    expect(bd.state.creates).toBe(0);
    expect(db.claims[0].buttondown_email_id).toBe("em-manual");
  });

  it("is held for a person to look at if Buttondown says it errored", async () => {
    const db = fakeDb();
    const bd = fakeButtondown();
    bd.emails.push({ id: "em-bad", status: "errored", absolute_url: "", subject: SUBJECT });
    const res = await sendRun("run-1", db.store, bd.api, db.now);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ ok: false, error: "buttondown_email_errored" });
    expect(bd.state.creates).toBe(0);
    expect(db.claims[0].buttondown_email_id).toBe("em-bad");
    expect(db.runs.get("run-1")?.status).toBe("rendered");
  });
});

describe("send preflight", () => {
  const subjectFor = () => SUBJECT;

  it("reports what a send would do and changes nothing", async () => {
    const db = fakeDb(["run-1", "run-2"]);
    const bd = fakeButtondown({ create: { outcome: "unknown", error: "no_response:timeout" } });
    const next = async (id: string) => (await sendPreflight(id, subjectFor, db.store, bd.api, db.now)).body.a_send_now_would;

    expect(await next("run-1")).toBe("send");
    await sendRun("run-1", db.store, bd.api, db.now);
    expect(await next("run-2")).toBe("wait_for_earlier_attempt");
    db.advance(CLAIM_GRACE_MS + 1);
    expect(await next("run-2")).toBe("send");
    bd.state.lookupDown = true;
    expect(await next("run-2")).toBe("blocked_until_buttondown_answers");
    bd.state.lookupDown = false;
    bd.emails.push({ id: "em-1", status: "sent", absolute_url: "u", subject: SUBJECT });
    expect(await next("run-2")).toBe("record_existing_email_without_sending");

    expect(bd.state.creates).toBe(1);
    expect(db.claims).toHaveLength(1);
    expect(db.claims[0]).toMatchObject({ run_id: "run-1", buttondown_email_id: null });
    expect(db.runs.get("run-2")?.status).toBe("rendered");
  });
});

describe("Buttondown client", () => {
  const reply = (status: number, body: unknown) =>
    (async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("treats a clear refusal as safe to retry and anything murkier as unknown", async () => {
    const create = (f: typeof fetch) => buttondownClient("key", f).create({ subject: SUBJECT, html: "<p>x</p>" });
    for (const status of [400, 401, 403, 422, 429]) {
      expect((await create(reply(status, { code: "nope" }))).outcome, String(status)).toBe("rejected");
    }
    for (const status of [409, 500, 502, 503, 504]) {
      expect((await create(reply(status, "oops"))).outcome, String(status)).toBe("unknown");
    }
    expect((await create((async () => { throw new Error("socket hang up"); }) as unknown as typeof fetch)).outcome).toBe("unknown");
    expect((await create(reply(201, {}))).outcome).toBe("unknown");
    expect(await create(reply(201, { id: "em-9", status: "about_to_send", absolute_url: "https://b/9" }))).toEqual({
      outcome: "sent",
      email: { id: "em-9", status: "about_to_send", absolute_url: "https://b/9" },
    });
  });

  it("does not call Buttondown at all without an API key", async () => {
    let calls = 0;
    const f = (async () => { calls++; return new Response("{}"); }) as unknown as typeof fetch;
    const client = buttondownClient("", f);
    expect(await client.create({ subject: SUBJECT, html: "" })).toMatchObject({ outcome: "rejected" });
    expect(await client.findBySubject(SUBJECT)).toMatchObject({ ok: false });
    expect(calls).toBe(0);
  });

  it("asks for a real send with the acknowledgement header", async () => {
    let seen: RequestInit | undefined;
    const f = (async (_u: string, init: RequestInit) => { seen = init; return new Response(JSON.stringify({ id: "e" }), { status: 201 }); }) as unknown as typeof fetch;
    await buttondownClient("key", f).create({ subject: SUBJECT, html: "<p>x</p>" });
    expect(seen?.method).toBe("POST");
    expect((seen?.headers as Record<string, string>)["X-Buttondown-Live-Dangerously"]).toBe("true");
    expect(JSON.parse(seen?.body as string)).toEqual({ subject: SUBJECT, body: "<p>x</p>", email_type: "public", status: "about_to_send" });
  });

  it("finds an issue by its exact subject and ignores drafts and near matches", async () => {
    let url = "";
    const results = [
      { id: "a", subject: `${SUBJECT} (Recovery)`, status: "sent", absolute_url: "ua" },
      { id: "b", subject: SUBJECT, status: "draft", absolute_url: "ub" },
      { id: "c", subject: SUBJECT, status: "sent", absolute_url: "uc" },
    ];
    const f = (async (u: string) => { url = u; return new Response(JSON.stringify({ results, next: null })); }) as unknown as typeof fetch;
    const found = await buttondownClient("key", f).findBySubject(SUBJECT);
    expect(found).toEqual({ ok: true, match: { id: "c", status: "sent", absolute_url: "uc" } });
    // The server-side filter uses only the plain-text date part of the subject.
    expect(new URL(url).searchParams.get("subject")).toBe("Tuesday, December 29, 2026");
    expect(new URL(url).searchParams.get("excluded_fields")).toBe("body");

    const none = (async () => new Response(JSON.stringify({ results: results.slice(0, 2), next: null }))) as unknown as typeof fetch;
    expect(await buttondownClient("key", none).findBySubject(SUBJECT)).toEqual({ ok: true, match: null });
  });

  it("will not say 'not found' when it could not look properly", async () => {
    const find = (f: typeof fetch) => buttondownClient("key", f).findBySubject(SUBJECT);
    expect((await find(reply(401, "bad key"))).ok).toBe(false);
    expect((await find(reply(200, { detail: "weird" }))).ok).toBe(false);
    expect((await find(reply(200, { results: [], next: "https://api/page2" }))).ok).toBe(false);
    expect((await find((async () => { throw new Error("timeout"); }) as unknown as typeof fetch)).ok).toBe(false);
  });
});
