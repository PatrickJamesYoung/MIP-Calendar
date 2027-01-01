# DC Daybook rebuild — architecture and operations

Status: **dry runs only**. Scheduled runs fetch, compose, validate, and
store a draft, but do not send unless the repository variable
`DAYBOOK_LIVE_SEND` is `true`. Nothing has been sent to subscribers yet.

## Why this exists

The Perplexity-era Daybook and Weekly Planner were paused after four
compounding failure modes:

1. Background network failures inside the Perplexity task runtime.
2. A race that published an inferior fallback while a good draft was
   still composing.
3. Weak validation — bad drafts could reach subscribers.
4. Archive correction landing after the send had already gone out.

This rebuild eliminates each one by moving off Perplexity and onto the same
GitHub Actions + Next.js API + Supabase runtime we already trust for the DC
events ingest.

## Runtime

- **Scheduler**: Vercel Cron (`vercel.json`) calls `/api/daybook/cron`,
  which handles daylight saving time and dispatches
  `.github/workflows/daybook.yml` with `trigger=cron`. Weekdays 06:15 ET
  (daybook), Sundays 07:00 ET (weekly planner).
- **Fetchers**: Python 3.11, `ingest/daybook/fetch_daybook_sources.py`.
  Each source is isolated; failure in one does not abort the run.
- **Composition**: deterministic, `src/lib/daybook/build.ts`. Every item a
  fetcher returns is copied into the briefing as is. No LLM. (The earlier
  LLM composer dropped movement-calendar events on 2026-10-12 and
  2026-10-29; it was removed in December 2026.)
- **Rendering, validation, send**: Next.js API routes at
  `/api/daybook/{run,sources,compose,send,alert}`, all bearer-gated by
  `DAYBOOK_BEARER_TOKEN`.
- **State**: Supabase, `0300_daybook_schema.sql`. Five tables:
  `daybook_runs`, `daybook_sources`, `daybook_drafts`, `daybook_sends`,
  `daybook_mirrors`. The `llm_*` columns on `daybook_drafts` are now
  always null.
- **Delivery**: Buttondown, single canonical send. No Gmail fallback.
- **Alerting**: Resend email to `ADMIN_NOTIFY_EMAILS`; workflow also
  fires `/api/daybook/alert` on failure.
- **Review**: `/admin/daybook/<run_id>` shows the rendered draft, the
  validation report, and a per-section table of what each source returned
  and whether the section was included, empty, skipped, or left out.

## Sources and sections

Sections appear in this order. A section with no items is left out.

| Section in the email | Source key | Where it comes from |
|---|---|---|
| Weather (daily edition only) | `weather` | National Weather Service forecast and active alerts for DC (api.weather.gov, no key) |
| Movement Calendar | `mip_calendar` | MIP calendar ICS feed (hard-required). The daily edition lists today and tomorrow under "Today" and "Tomorrow" headings; a day with no events gets no heading. The weekly edition lists the week by day. |
| AlertDC | `alert_dc` | AlertDC list page; crime alerts skipped; publication day plus the day before; traffic updates from before the publication day skipped unless about First Amendment activity or an advance traffic advisory |
| Congressional Press Pool | `ebbs` | Senate EBBS "Upcoming Schedule" (ebbs.senate.gov) |
| Congressional Committee Schedule | `congress` | api.congress.gov committee meetings |
| Supreme Court | `scotus` | The Court's per-session argument calendar PDFs |
| Trump's Schedule | `forth` | Factba.se / Roll Call public calendar |
| Mayor's Office | `mayor` | "Mayor ... Public Calendar" releases in the mayor.dc.gov newsroom |
| DC Council | `dc_council` | Council Hearings Management System (lims.dccouncil.gov) |

Rules:

- **Failed section**: if a source fails, or returns something the parser
  does not recognize, the whole section is left out and the failure is
  recorded on the run. Parsers raise on unrecognized page structure rather
  than returning an empty list, so a site redesign shows up as a failed
  source instead of a silently missing section.
- **Malformed item**: if any one item in a section fails its schema, the
  whole section is left out (never a partial list). For the movement
  calendar this blocks the send.
- **Friday rule**: on Fridays the daily edition skips the Congressional
  Press Pool and Committee Schedule and shows a one-line note that
  Congress is typically out of session.
- **Weekly edition**: each line carries its day ("Mon, Dec 28 · 5:00 PM").

Known limits of the sources:

- Supreme Court: argument days only (not opinion or order days). Case
  names are converted from the calendar's ALL CAPS, which loses unusual
  capitalization ("PepsiCo" becomes "Pepsico").
- Senate EBBS: the parser was written against two saved copies of the
  page (October and December 2026), neither from a busy in-session day.
- DC Council: the hearings system has no per-hearing public link, so
  every item links to the hearings calendar.
- Mayor: if the day's release is not posted by the time the run starts,
  the section is left out. "Watch Live" lines appear in the location.
- AlertDC: at most 12 alerts; detail text cut at 320 characters.
- AlertDC traffic rule: an alert counts as a traffic update when its
  headline names a road, lane, street, ramp, bridge, tunnel, highway or
  sidewalk closure, or says traffic, crash, collision, disabled vehicle
  or detour. One issued before the publication date is left out, with
  two exceptions that stay for the whole window like any other alert:
  its headline or text says "First Amendment", or its headline says
  "Traffic Advisory" (the notice MPD issues ahead of a planned event, so
  it shows the day it is issued and the day after). Same-day traffic
  updates are kept. The payload records the count as
  `past_traffic_skipped`.
- Congressional committees: titles longer than 280 characters are
  shortened in the email and link to the full listing. The fetcher looks
  up at most 40 meetings per chamber from a list filtered by update date,
  so a busy week could be under-reported; the stored payload now records
  `scanned` (total, listed, examined per chamber) and `capped` so this
  can be checked in `daybook_sources`. Not yet checked on an in-session
  week.
- Weather: daily edition only. The forecast, temperatures, wind, and
  alerts are printed exactly as the National Weather Service gives them
  for downtown DC; sunrise and sunset are computed locally (`astral`).
  The section is left out if the forecast is for a different date than
  the publication, or was last updated more than 30 hours ago. If only
  the alerts request fails, the forecast is still shown without an alert
  banner and the payload records `alerts_error`. Alerts are only attached
  when the publication date is today. Weather alone does not count as
  content for the `has_content` check.

### Python to TypeScript contract

`ingest/daybook/contract_sample.py` runs the real parsers over the saved
real responses in `ingest/daybook/fixtures/` and the result is committed
at `tests/fixtures/daybook-source-payloads.json`. `pytest` fails if that
file is out of date; `npm test` fails if `build.ts` rejects any item in
it. Change a parser, regenerate the file (command in the module
docstring), and run both test suites.

## How duplicate sends are prevented

Three layers, all required:

1. `/api/daybook/run` refuses to start a new run when a `sent` or
   `mirrored` run already exists for `(publication_date, edition)`.
2. `/api/daybook/send` INSERTs into `daybook_sends` **before** calling
   Buttondown; the UNIQUE constraint on `(publication_date, edition)`
   turns any concurrent send attempt into a `23505` error. It then asks
   Buttondown whether an email with this subject already exists, and
   records that email instead of creating a second one.
3. GitHub Actions `concurrency:` group prevents overlapping runs of the
   same edition.

The Perplexity race that published a fallback while a better draft was
still composing is impossible here because composition and send are two
separate synchronous API calls, and only `status='rendered'` runs can
be sent.

## When a send fails

The `daybook_sends` row is a claim, taken before Buttondown is called.
A row with no `buttondown_email_id` is an attempt that was never
confirmed, not a send. What happens to the claim depends on what
Buttondown said (`src/lib/daybook/send.ts`):

| Buttondown's answer | Claim | Retry |
|---|---|---|
| Refused (400, 401, 403, 404, 422, 429, or no API key) | Deleted | Re-run the workflow at any time |
| Unclear (timeout, 5xx, 409, accepted without an id) | Kept | The next attempt looks the subject up at Buttondown. Found: it records the email and sends nothing. Not found: it waits until the claim is 10 minutes old, then takes it over and sends |
| Lookup itself failed | Kept if it belonged to an earlier attempt; otherwise deleted | Nothing is sent until Buttondown can be asked |

`GET /api/daybook/send?run_id=…` reports which of these a send would do
right now, without changing anything. The workflow calls it on every
run ("Send preflight"), so a broken Buttondown key shows up in a test
run rather than on a send morning.

A match is an email with exactly the same subject that is not a draft
and not deleted. Sending an issue by hand from Buttondown with the same
subject therefore also stops the pipeline from sending it again.

## Pre-send validation

See `src/lib/daybook/validation.ts`. Every check is deterministic. Any
failure sets `daybook_runs.status='blocked'`, fires an alert, and prevents
`/send` from proceeding.

Current checks:

- Subject present and contains the publication date.
- No template placeholders in rendered HTML (`{{...}}`, `TODO`,
  `undefined`, `[object Object]`, `NaN`, bare `null`).
- Movement calendar item count matches the source ICS count.
- Buttondown publication home resolves (HEAD check).
- HTML byte size between 500 bytes and 500 KB.
- No section header with an empty body.
- The briefing has at least one item.
- No section is partially carried over (it is whole or absent), and the
  section report matches the draft.
- Sections left out for errors are listed (informational; does not block).
- Special note: if one is assigned to the date it is in the email, whole
  and above the first section. A note that exists but could not be read
  or fails its checks blocks the run. The placeholder scan above skips
  the note's own text, since that is a person's writing ("todo" is also
  a Spanish word).

Add checks liberally; false positives (blocked sends) are cheap, false
negatives (bad drafts sent) are the failure mode we are engineering out.

## Special notes

An admin can put a message at the very top of one day's update: a
comment, a highlighted event, a fundraising pitch.

- Where: admin, Daybook, Special notes (`/admin/daybook/notes`). Pick a
  date, write an optional headline and a message, and optionally add a
  button (text plus link). The form shows the note as it will look.
- Storage: `daybook_notes` (migration 0302), one row per
  `publication_date` (UNIQUE). RLS is on with no policies; only the
  service-role client reads or writes it.
- How it gets into the email: `/api/daybook/compose` looks up the row
  whose `publication_date` equals the run's, and nothing else. That is
  what keeps a note to its own day: no other run can pick it up, so it
  cannot repeat. A weekday note goes on the Daybook, a Sunday note on the
  Weekly Planner; Saturdays are refused because nothing is published.
- Formatting: plain text. Blank line for a new paragraph, `**bold**`,
  `[text](https://...)` links, and bare web addresses are linked.
  Everything else is escaped (`renderNoteBlock` in `render.ts`).
- Once that date's update has been sent, its note is locked as a record:
  it cannot be changed, moved or deleted. A note cannot be added to a
  date that has already gone out, or to a past date.
- The note does not count as briefing content. A day with a note and no
  events is still held by the `has_content` check.
- The notes page shows what happened to each one: Scheduled, Sent, "Update
  went out without it", or "Not sent: no update went out that day".
- Rules live in `src/lib/daybook/note.ts` and `note-admin.ts`; tests in
  `tests/daybook-note.test.ts`.

## Public page

Each edition is also posted on the web, with an archive and a sign-up
button.

- Where: `/daybook` (latest edition), `/daybook/YYYY-MM-DD` (one edition),
  and the same two without the site header and footer at `/embed/daybook`
  and `/embed/daybook/YYYY-MM-DD`, for placing inside the Squarespace site.
  The embed pages report their height to the parent page (message type
  `mip-daybook-height`) so the frame can be sized to fit.
- What is shown: the stored draft itself (`daybook_drafts.rendered_html`),
  so the page and the email always say the same thing. Nothing is
  re-fetched or re-written.
- When an edition appears. All of these must hold (`publishedEditions` in
  `src/lib/daybook/public.ts`):
  - its draft passed every pre-send check,
  - the run that built it started on the edition's own day, Eastern time,
    so a test or re-run made on another day never shows,
  - its date is not in the future and not before `WEB_START`.

  Sending is not required. The page posts as soon as the morning draft
  passes, whether or not the email goes out.
- If a day has several runs, the newest passing one wins; a later run that
  fails does not take down a good edition. A manual run started on the
  same day therefore replaces that day's page, the same as a re-run would.
- A special note is part of the draft, so it appears on that day's page
  and stays there in the archive.
- Safety: before stored HTML is placed on a page, `webHtml` checks it
  against a short list of tags and attributes the renderer uses. Anything
  else (scripts, images, forms, event handlers, non-web links, comments)
  means that edition is withheld and the reason is logged. The latest page
  then falls back to the previous edition.
- Reads use the service-role client (`public-data.ts`) because the daybook
  tables have RLS with no policies. It selects only what the page needs.
- The sign-up button goes to the Buttondown subscribe page (`SIGNUP_URL`).
- Tests: `tests/daybook-public.test.ts`.

## User-preference honoring

- Empty, non-substantive, and failed sections are dropped from the
  rendered output rather than shown with "N/A".
- Weather appears in the email only; it is omitted from the Notion
  payload (`renderForNotion`). The
  Notion mirror route itself was never built.
- Failures land in email.

## Environment

| Env var | Where | Purpose |
|---|---|---|
| `DAYBOOK_API_BASE` | Actions secret | e.g. `https://mip-calendar.vercel.app` |
| `DAYBOOK_BEARER_TOKEN` | Actions secret + Vercel env | Shared secret for `/api/daybook/*` |
| `BUTTONDOWN_API_KEY` | Vercel env | Publication delivery |
| `RESEND_API_KEY` | Vercel env | Failure alerts |
| `EMAIL_FROM` | Vercel env | From address on alerts |
| `ADMIN_NOTIFY_EMAILS` | Vercel env | Comma-separated recipients |
| `CONGRESS_API_KEY` | Actions secret | api.congress.gov |

`PERPLEXITY_API_KEY` and `DAYBOOK_PERPLEXITY_MODEL` were used by the
removed LLM composer and are no longer read by the Daybook.

## Running it

- Safe test that cannot send: Actions → Daybook → Run workflow and leave
  everything at its default (or `gh workflow run daybook.yml -f edition=daybook`).
  `dry_run` defaults to on, so the send step is skipped. A run with
  `trigger=cron` is also skipped while `DAYBOOK_LIVE_SEND` is unset.
- Sending by hand: Run workflow with `trigger=manual` and `dry_run`
  unchecked (`-f trigger=manual -f dry_run=false`). This emails every
  subscriber. It is the only way a hand-started run can send.
- Tests: `pip install -r ingest/requirements.txt pytest && python3 -m pytest ingest/daybook`
  and `npm test`. No CI workflow runs these yet.

## Email design

`render.ts` outputs the MIP card layout in the colors and type of the MIP
style guide (December 2026; admin wiki page `mip-style-guide`): a Pale
Tint (`#F7F5FC`) page, one white card per section with a Chartreuse
(`#C2E812`) rule under a Royal Violet (`#3D2877`) heading in Title Case, a
Royal Violet time column and links, Ink (`#1B1236`) body text, chamber
tags on committee meetings (Chartreuse House, Royal Violet Senate,
Lavender joint), and an Ink footer. A special note, when there is one, is
a white card with a Royal Violet left edge above the first section; its
button is a Royal Violet pill with a white label. Weather alerts are
highlight blocks with a Pink (`#E60086`) edge. There is no header block;
Buttondown supplies its own.

- Work Sans for everything: headings ExtraBold 800, day bands and
  subheads Bold 700, titles, times, tags and buttons SemiBold 600, body
  Regular 400. No uppercase or letter-spacing; headings and labels are
  Title Case. Work Sans is loaded from Google Fonts. Mail clients that
  block web fonts (Gmail among them) show Arial instead.
- Palette colors only. Text on Chartreuse is Royal Violet or Ink, never
  white. Secondary text is `#5b546e` (the website's `--mip-muted`). A
  test in `tests/daybook-build.test.ts` fails if any other color, an
  uppercase transform or Montserrat comes back.
- Tables and inline styles only. Every colored cell sets both `bgcolor`
  and `background-color`; no CSS backgrounds on `div`/`p`.
- The weekly edition groups each section's rows under a Pale Tint band
  per day instead of repeating the date on every line.
- The colors live in `BRAND` at the top of `render.ts`.
- The public page shows the stored HTML, so editions built before this
  change keep the earlier look (gray page, blue links, uppercase
  headings) in the archive. With the new site on, the page around the
  edition uses the site's own pieces: the stacked title band, pill
  buttons and the Pale Tint side column for the archive.
- Not yet confirmed: how Buttondown wraps or rewrites this HTML in a
  real send. Check the first live issue in Gmail and Apple Mail.

## What is NOT yet built

- `/api/daybook/mirror` for a Notion post-send step.
