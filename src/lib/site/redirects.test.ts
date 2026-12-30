import { afterEach, describe, expect, it, vi } from "vitest";
import addresses from "../../../data/site-addresses.json";
import { hostAfterCutover } from "./hosts";
import { FIXED_RULES, mayHaveRule, resolveAddress, type RedirectSnapshot } from "./redirects";

const snapshot = (
  redirects: [string, string | null][] = [],
  published: string[] = []
): RedirectSnapshot => ({ redirects: new Map(redirects), published: new Set(published) });

const POST = "/updates/newsies";

describe("old Squarespace addresses", () => {
  it("covers all 56, each once", () => {
    expect(new Set(addresses.addresses.map((a) => a.path)).size).toBe(56);
  });

  it.each([...addresses.addresses, ...addresses.extras])("$path: $expect", (entry) => {
    const outcome = resolveAddress(entry.path, snapshot());
    const to = "to" in entry ? entry.to : undefined;
    if (entry.expect === "page") expect(outcome).toEqual({ type: "pass" });
    else if (to) expect(outcome).toEqual({ type: "redirect", to });
    else expect(outcome).toEqual({ type: "gone" });
  });

  it("has no fixed rule that leads to another", () => {
    for (const { to } of FIXED_RULES.values()) if (to) expect(FIXED_RULES.has(to)).toBe(false);
  });
});

describe("rules from the database", () => {
  it("shows an old post while it is published", () => {
    expect(resolveAddress(POST, snapshot([], [POST]))).toEqual({ type: "pass" });
  });

  it("redirects the Get Involved posts even while published", () => {
    const path = "/updates/get-involved-with-the-movement-infrastructure-project-bykmk";
    expect(resolveAddress(path, snapshot([], [path]))).toEqual({ type: "redirect", to: "/contact" });
  });

  it("leaves posts to the page itself when the database cannot be read", () => {
    expect(resolveAddress(POST, null)).toEqual({ type: "pass" });
    expect(resolveAddress("/borrow-gear", null)).toEqual({ type: "redirect", to: "/gear" });
  });

  it("follows a renamed post, and a renamed target, in one step", () => {
    expect(resolveAddress(POST, snapshot([[POST, "/updates/new"]]))).toEqual({
      type: "redirect",
      to: "/updates/new",
    });
    expect(resolveAddress("/about-1", snapshot([["/about", "/about-us"]]))).toEqual({
      type: "redirect",
      to: "/about-us",
    });
  });

  it("does not loop, and cannot take over an app address", () => {
    expect(resolveAddress("/a", snapshot([["/a", "/b"], ["/b", "/a"]]))).toEqual({ type: "pass" });
    expect(resolveAddress("/admin", snapshot([["/admin", "/x"]]))).toEqual({ type: "pass" });
    expect(mayHaveRule("/calendar")).toBe(false);
    expect(mayHaveRule("/")).toBe(false);
  });
});

describe("hosts after cutover", () => {
  const D = "movementinfrastructureproject.org";
  it.each([
    [`app.${D}`, "/calendar", `www.${D}`],
    [`app.${D}`, "/admin/site", `app.${D}`],
    [`www.${D}`, "/admin", `app.${D}`],
    [`www.${D}`, "/administer", `www.${D}`],
    [`app.${D}`, "/calendar.ics", `app.${D}`],
    [`app.${D}`, "/api/daybook/cron", `app.${D}`],
    [`app.${D}`, "/e/rally/ics", `app.${D}`],
    [`calendar.${D}`, "/e/rally", `www.${D}`],
    [`calendar.${D}`, "/calendar.ics", `app.${D}`],
    ["localhost:3000", "/calendar", "localhost:3000"],
  ])("%s%s is served from %s", (host, path, expected) => {
    expect(hostAfterCutover(host, path)).toBe(expected);
  });
});

describe("proxy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const NEXT = "next";
  async function ask(url: string, env: Record<string, string>, method = "GET") {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_NEW_SITE", env.NEW ?? "");
    vi.stubEnv("NEXT_PUBLIC_SITE_ON_WWW", env.WWW ?? "");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    vi.doMock("@/lib/supabase/middleware", () => ({
      updateSession: async () => new Response(NEXT),
    }));
    vi.doMock("./redirect-snapshot", () => ({ getRedirectSnapshot: async () => snapshot() }));
    const { NextRequest } = await import("next/server");
    const { proxy } = await import("@/proxy");
    const request = new NextRequest(url, { method, headers: { host: new URL(url).host } });
    const response = await proxy(request, { waitUntil() {} } as never);
    return [response.status, response.headers.get("location")];
  }
  const APP = "https://app.movementinfrastructureproject.org";
  const WWW = "https://www.movementinfrastructureproject.org";
  const OLD = "https://calendar.movementinfrastructureproject.org";

  it("changes nothing while the new site is off, even if the www switch is on", async () => {
    for (const env of [{}, { WWW: "1" }] as Record<string, string>[]) {
      expect(await ask(`${APP}/borrow-gear`, env)).toEqual([200, null]);
      expect(await ask(`${APP}/survey`, env)).toEqual([200, null]);
      expect(await ask(`${OLD}/e/x?a=1`, env)).toEqual([308, `${APP}/e/x?a=1`]);
    }
  });

  it("applies old addresses but moves no host when only the new site is on", async () => {
    const env = { NEW: "1" };
    expect(await ask(`${APP}/borrow-gear?a=1`, env)).toEqual([301, `${APP}/gear?a=1`]);
    expect(await ask(`${APP}/survey`, env)).toEqual([410, null]);
    expect(await ask(`${APP}/calendar`, env)).toEqual([200, null]);
    expect(await ask(`${OLD}/e/x`, env)).toEqual([308, `${APP}/e/x`]);
  });

  it("moves path and host together after cutover", async () => {
    const env = { NEW: "1", WWW: "1" };
    expect(await ask(`${APP}/borrow-gear`, env)).toEqual([301, `${WWW}/gear`]);
    expect(await ask(`${OLD}/`, env)).toEqual([301, `${WWW}/calendar`]);
    expect(await ask(`${WWW}/admin/site?x=1`, env)).toEqual([301, `${APP}/admin/site?x=1`]);
    expect(await ask(`${WWW}/calendar`, env)).toEqual([200, null]);
    expect(await ask(`${APP}/submit`, env, "POST")).toEqual([200, null]);
  });
});
