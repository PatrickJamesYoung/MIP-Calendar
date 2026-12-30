# Moving www to this app: addresses and switches

Every old Squarespace address ends as a page, one permanent redirect, or "gone" (410).

| What | Where |
|---|---|
| Old-address rules | `FIXED_RULES` in `src/lib/site/redirects.ts` |
| Renames and later additions | `site_redirects` table (renames are added automatically) |
| Expected outcome of each address | `data/site-addresses.json` |
| Which host serves what | `src/lib/site/hosts.ts` |
| Launch test | `scripts/check-addresses.mjs` |

Old posts give way to the editor: publishing one brings its address back within about
a minute, and archiving it makes the address "gone". The five "Get Involved"
posts are the exception: they always redirect to `/contact`. A row in `site_redirects` is
ignored while a published page sits at the same address.

## Switches

Both are read when the app is built, so changing one needs a new deployment.

- `NEXT_PUBLIC_NEW_SITE=1`: new pages and old-address rules. No host changes.
- `NEXT_PUBLIC_SITE_ON_WWW=1`: public pages move from app.* to www.*, and the sitemap
  and robots.txt list www.*. Does not move visitors unless the first switch is also on.
  **Do not set it before www.* points at Vercel**, or visitors are sent to Squarespace.

Canonical and share-card addresses, structured data, the sitemap, robots.txt, and links
to public pages in emails, embeds and calendar feeds all come from `PUBLIC_ORIGIN` and move
with the second switch. Admin links in emails, invites, and the Zapier callback use
`NEXT_PUBLIC_SITE_URL`, which stays `https://app.movementinfrastructureproject.org`.

Admin and sign-in stay on app.*. Background routes, `/embed`, and calendar feeds are
answered on whichever host was asked, so existing subscriptions keep working.

## Cutover order

1. Run the launch test locally (below) until everything passes.
2. Add www.* and the bare domain to the Vercel project. Do not set a redirect between
   them in Vercel: the app does it, which keeps old links to one redirect.
3. Point DNS at Vercel and wait until www.* is served by this app.
4. Set both switches for Production and redeploy. Leave `NEXT_PUBLIC_SITE_URL` on app.*.
   Before or with this step, outside this app: add www.* and the bare domain to the
   Cloudflare Turnstile widget's hostnames, and to Givebutter's allowed domains if the
   account restricts them. Supabase sign-in addresses need no change (sign-in stays on app.*).
5. Run `node scripts/check-addresses.mjs https://www.movementinfrastructureproject.org --launch`.

To undo step 4, remove `NEXT_PUBLIC_SITE_ON_WWW` and redeploy. Browsers may remember
a redirect for up to an hour.

## Running the launch test locally

```sh
NEXT_PUBLIC_NEW_SITE=1 NEXT_PUBLIC_SITE_ON_WWW=1 npm run build
NEXT_PUBLIC_NEW_SITE=1 NEXT_PUBLIC_SITE_ON_WWW=1 npm start
node scripts/check-addresses.mjs http://localhost:3000 --launch
```

Leave off `--launch`, and the second switch, to check only the old addresses.
