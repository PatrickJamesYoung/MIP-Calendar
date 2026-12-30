# Main flows

What a visitor can do on the public site, and what they should see when it
works. Replay this list in a real browser, at desktop width and at 375 px,
after any change to public pages. Admin flows are not covered here.

Do not submit the public forms against the production database while
testing. Fill them in and stop before the final button unless you are on a
test project.

## Root address goes to the calendar
- Start: `/`
- Steps: load the page
- Expect: lands on `/calendar`

## Calendar loads with featured actions and the feed
- Start: `/calendar`
- Steps: load the page
- Expect: heading "Movement Calendar"; "Subscribe to calendar" and "Submit an event" buttons; "Upcoming Events" with featured cards when any are featured; a day-by-day list of events

## Calendar feed shows more events on request
- Start: `/calendar` (the embedded calendar at `/embed` behaves the same)
- Steps: scroll to the end of the day-by-day list; press "Show more events"; open an event from the newly shown days; go Back
- Expect: the list first shows whole days holding at least 30 events, with a line such as "Showing 32 of 443 events, through Thursday, January 7." and the footer directly below; each press adds at least 30 more events without moving the page, and keyboard focus moves to the first newly shown day; Back returns to the longer list at the same place; after the last press the line reads "Showing all N events." and the button is gone; a fresh visit starts from the first batch again

## Calendar views switch
- Start: `/calendar`
- Steps: choose 3 Day, Week, Month, then Feed in the view switcher
- Expect: each view draws events; the address gains `?view=`; Feed returns the day-by-day list

## Calendar filters and search
- Start: `/calendar`
- Steps: untick an overlay calendar in the left column (phones: open Filters); type a word in the search box
- Expect: events from that calendar disappear; the list narrows to matches

## Event page opens from the calendar
- Start: `/calendar`
- Steps: click any event title
- Expect: `/e/<slug>` with the event title as the heading, a "When" row, and "Add to calendar" links; the back link returns to the calendar

## Submit an event form
- Start: `/submit`
- Steps: load the page; tab through the fields
- Expect: heading "Submit an event"; sections "About you" and the event details; every field announces its label; the Turnstile check appears above the submit button

## Subscribe page
- Start: `/subscribe`
- Steps: load the page; click Copy next to the subscription address
- Expect: heading "Subscribe to the calendar"; Google, Apple, Outlook, and Fantastical instructions; the button confirms the copy

## Gear library browse and request
- Start: `/gear`
- Steps: search for "speaker"; pick a category; change the sliding-scale tier; open an item; add it; choose "Review request"
- Expect: heading "Gear Library"; the item count and prices change; the item dialog shows a photo and description; `/gear/reserve` shows "Review your request" with the item listed

## Space reservations browse and request
- Start: `/spaces` (`/space` once the new site is switched on; `/spaces` then forwards there)
- Steps: open a space; select it; continue
- Expect: heading "Space Reservations"; the space dialog shows a photo; `/spaces/reserve` (`/space/reserve` on the new site) shows "Review your request"

## Daybook page and archive
- Start: `/daybook`
- Steps: load the page; open a past date
- Expect: the latest Daybook, a sign-up form, and an archive list; `/daybook/<date>` shows that day's edition
- Note: needs the server-side database key, so test on a Vercel preview rather than a bare local copy

## Schedules
- Start: `/congressional-schedule` and `/supreme-court`
- Steps: load each page
- Expect: headings "2027 Congressional Schedule" and "Supreme Court Argument Calendar" with dated entries

## Reservation policies
- Start: `/reservations/privacy` and `/reservations/terms`
- Steps: load each page
- Expect: headings "Privacy Policy" and "Terms of Use"

## Embeds still work inside Squarespace
- Start: `/embed`, `/embed/featured`, `/embed/spaces`
- Steps: load each page
- Expect: no site header or footer; "Upcoming Events" on `/embed`; the pages may be framed by movementinfrastructureproject.org and nowhere else

## Site header
- Start: any public page
- Steps: desktop: open About and DC Resources; phone: open the menu button
- Expect: every link listed opens; the logo loads from this site; the menu button reports open and closed

## Footer link to admin sign-in
- Start: any public page with a footer, such as `/calendar`
- Steps: scroll to the footer; choose "Admin sign in"
- Expect: the link is the last one in the footer's legal row; someone not signed in lands on `/admin/login` with "Continue with Google"; someone already signed in as an admin lands in the admin; `/embed` pages have no footer and so no link

## Combined-site header and footer (preview switch on)
Shown only when `NEXT_PUBLIC_NEW_SITE=1`, or on Vercel previews of branches named `site-…`. With the switch off, the "Site header" flow above applies unchanged.
- Start: any public page, desktop and phone
- Steps: press Tab once, then Enter; desktop: open DC Resources and About by click, press Escape, click outside; phone: tap Menu, press Escape, tap a quick link
- Expect: the first Tab stop is "Skip to content" and Enter moves focus past the header; menus open on click only, report open and closed, and Escape returns focus to the button that opened them; Calendar, Gear, Space, and Donate stay visible on a phone without opening the menu; the page you are on is marked in the header; the footer lists every destination, and its last link, "Admin sign in", opens the admin sign-in page (or the admin itself for someone already signed in); `/embed` pages show neither header nor footer; no sideways scrolling from 320px to 1280px

## Website pages and updates: writing and publishing (admin)
Admin only, under Website in the admin menu. Uses the tables from migrations 0400 and 0401.
- Start: `/admin/site`
- Steps: New page; pick Page or Update; type a title (the address fills in); Create draft; write text with headings, a list, a link, and an image; Save draft; Preview; Publish; change the title and Save draft; Publish changes; change it again, Save draft, then Discard unpublished changes; Unpublish; Archive; Restore as draft
- Expect: a new item starts as a draft; an address already used by another part of the site (for example `/gear`) is refused for pages; an image cannot be added without a description, and Publish is refused while any image lacks one; Save draft on a published page leaves the public version untouched, shows "Published, with unpublished changes", and Preview shows the draft under a yellow bar; Publish changes replaces the public version; Discard returns the editor to the published text; Unpublish and Archive take the page off the public site; Delete is offered only for an item that has never been published; "Unsaved changes" shows until saved and the browser warns before leaving
- Page settings (address, summary, lead image, search title and description, hide from search engines) apply as soon as Save settings is pressed, including on a published page; a lead image needs a description; changing the address of a page that has been published adds a permanent redirect row from the old address

## Website pages and updates: public view (preview switch on)
Answer 404 unless `NEXT_PUBLIC_NEW_SITE=1` or a Vercel preview of a `site-…` branch.
- Start: `/<address>` for a published page, `/updates`, `/updates/<address>`
- Steps: load each; load an address that does not exist; load a draft's address
- Expect: the title is the only top-level heading; body images load at screen size with their descriptions; wide tables scroll inside themselves; an update shows its date and a link back to Updates; `/updates` lists published updates newest first, or "Nothing posted yet"; unknown, draft, and archived addresses answer 404; nothing a script could run appears in the page, whatever was stored

## Old calendar host redirects
- Start: `https://calendar.movementinfrastructureproject.org/<any path>`
- Steps: load the address
- Expect: lands on the same path at `app.movementinfrastructureproject.org`
