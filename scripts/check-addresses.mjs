#!/usr/bin/env node
/**
 * Launch test: asks a running copy of the site for every old Squarespace
 * address and prints PASS or FAIL. Only reads pages; never submits anything.
 *
 *   node scripts/check-addresses.mjs http://localhost:3000
 *   node scripts/check-addresses.mjs https://www.movementinfrastructureproject.org --launch
 *
 * --launch also checks the app.*, calendar.* and bare-domain moves, the
 * sitemap and robots.txt, and counts undecided addresses as failures.
 * Against localhost, --launch pretends to be each real host, so the copy
 * must be built with NEXT_PUBLIC_NEW_SITE=1 and NEXT_PUBLIC_SITE_ON_WWW=1.
 *
 * Expected outcomes live in data/site-addresses.json. Exit code 1 on any FAIL.
 */
import { readFile } from "node:fs/promises";

const args = process.argv.slice(2);
const launch = args.includes("--launch");
const baseArg = args.find((a) => !a.startsWith("--"));
if (!baseArg) {
  console.error("Usage: node scripts/check-addresses.mjs <base URL> [--launch]");
  process.exit(2);
}
const base = new URL(baseArg).origin;
const DOMAIN = "movementinfrastructureproject.org";
const WWW = `https://www.${DOMAIN}`;
const isLocal = ["localhost", "127.0.0.1"].includes(new URL(base).hostname);

/** Fetch without following redirects. Locally, real hosts are simulated. */
async function get(url) {
  const u = new URL(url);
  const simulate = isLocal && u.hostname.endsWith(DOMAIN);
  const res = await fetch(simulate ? base + u.pathname + u.search : url, {
    redirect: "manual",
    headers: simulate ? { "x-forwarded-host": u.host } : {},
    signal: AbortSignal.timeout(30_000),
  });
  const location = res.headers.get("location");
  return {
    status: res.status,
    location: location && new URL(location, url).href,
    body: await res.text(),
  };
}

const origin = launch ? WWW : base;

/** Null when the page is fine, otherwise what is wrong with it. */
async function pageProblem(url) {
  const r = await get(url);
  if (r.status !== 200) return `expected a page, got ${r.status}${r.location ? ` to ${r.location}` : ""}`;
  if (!/<title>[^<]+<\/title>/.test(r.body)) return "page has no title";
  if (launch) {
    const canonical = r.body.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    if (!canonical) return "page has no canonical address";
    if (new URL(canonical).origin !== WWW) return `canonical address is ${canonical}`;
  }
  return null;
}

async function redirectProblem(from, to, finalIsPage = true) {
  const r = await get(from);
  if (r.status !== 301 && r.status !== 308) return `expected a permanent redirect, got ${r.status}`;
  if (r.location?.replace(/\/$/, "") !== to.replace(/\/$/, "")) return `redirects to ${r.location}, not ${to}`;
  if (!finalIsPage) return null;
  const problem = await pageProblem(to);
  return problem && `target ${new URL(to).pathname}: ${problem}`;
}

/** Returns [problem or null, what was found, true if publishing settled it]. */
async function check({ path, expect, to }) {
  const url = origin + path;
  if (expect === "page") return [await pageProblem(url), "page"];
  if (expect === "redirect") return [await redirectProblem(url, origin + to), `redirect to ${to}`];
  const { status } = await get(url);
  if (expect === "gone") return [status === 410 ? null : `expected 410, got ${status}`, "gone"];
  if (status === 200) return [await pageProblem(url), "page (published)", expect === "page-or-gone"];
  if (expect === "page-or-redirect") {
    return [await redirectProblem(url, origin + to), `redirect to ${to} (not published)`];
  }
  return [status === 410 ? null : `expected a page or 410, got ${status}`, "gone (not published)"];
}

let failed = 0;
let passed = 0;
function report(name, problem, found, undecided = false) {
  const issue = problem ?? (launch && undecided ? "still needs a decision" : null);
  if (issue) failed++;
  else passed++;
  console.log(
    `${issue ? "FAIL" : "PASS"}  ${name}  ${issue ?? found}${undecided && !issue ? "  [undecided]" : ""}`
  );
}
async function run(name, work, undecided) {
  try {
    const [problem, found, settled] = await work();
    report(name, problem, found, undecided && !settled);
  } catch (error) {
    report(name, `no answer (${error.message})`);
  }
}

const list = JSON.parse(
  await readFile(new URL("../data/site-addresses.json", import.meta.url), "utf8")
);

console.log(`Checking ${origin}${origin === base ? "" : ` (via ${base})`}\n\nOld addresses`);
for (const a of list.addresses) await run(a.path, () => check(a), a.decision === "undecided");
const old = { passed, failed };
console.log("\nOther old Squarespace links");
for (const a of list.extras) await run(a.path, () => check(a), a.decision === "undecided");

if (launch) {
  console.log("\nHost moves");
  const APP = `https://app.${DOMAIN}`;
  const OLD = `https://calendar.${DOMAIN}`;
  const moves = [
    [`${APP}/calendar`, `${WWW}/calendar`],
    [`${APP}/borrow-gear`, `${WWW}/gear`],
    [`${OLD}/`, `${WWW}/calendar`],
    [`${OLD}/submit`, `${WWW}/submit`],
    [`https://${DOMAIN}/borrow-gear`, `${WWW}/gear`],
    [`${WWW}/admin/login`, `${APP}/admin/login`, false],
  ];
  for (const [from, to, isPage] of moves) {
    await run(from, async () => [await redirectProblem(from, to, isPage), `redirect to ${to}`]);
  }
  for (const url of [`${APP}/admin/login`, `${APP}/calendar.ics`]) {
    await run(url, async () => {
      const { status } = await get(url);
      return [status === 200 ? null : `expected 200, got ${status}`, "stays on app"];
    });
  }

  console.log("\nSitemap and robots.txt");
  await run("/robots.txt", async () => {
    const { body } = await get(`${WWW}/robots.txt`);
    return [body.includes(`Sitemap: ${WWW}/sitemap.xml`) ? null : "does not point to the www sitemap", "points to the www sitemap"];
  });
  let urls = [];
  await run("/sitemap.xml", async () => {
    const { body } = await get(`${WWW}/sitemap.xml`);
    urls = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const wrong = urls.filter((u) => new URL(u).origin !== WWW);
    if (!urls.length) return ["lists nothing"];
    return [wrong.length ? `${wrong.length} not on www, e.g. ${wrong[0]}` : null, `${urls.length} addresses, all on www`];
  });
  // Event pages number over a thousand; every other listed page is opened.
  for (const url of urls.filter((u) => !new URL(u).pathname.startsWith("/e/"))) {
    await run(`sitemap ${new URL(url).pathname}`, async () => {
      const { body } = await get(url);
      const hidden = /<meta name="robots" content="[^"]*noindex/.test(body);
      return [(await pageProblem(url)) ?? (hidden ? "listed, but marked noindex" : null), "page"];
    });
  }
}

console.log(`\n${old.passed} of ${list.addresses.length} old addresses pass. ${passed} checks passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
