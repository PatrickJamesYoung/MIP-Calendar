/**
 * Image hosts this app is willing to resize.
 *
 * Shared by next.config.ts (which tells the image optimizer what it may
 * fetch) and src/lib/images.ts (which decides whether to ask it). Keep the
 * list short and specific: every host here can be fetched through our
 * optimizer by anyone who knows the URL, and Vercel bills per new resize.
 *
 *  - our own Supabase storage: gear, space, and submitted event photos
 *  - Squarespace's CDN: posters on events imported from partner sites
 *  - Action Network's upload bucket: posters on Action Network events
 *  - Mobilize's image CDN: posters on Mobilize events
 *
 * Posters on one-off hosts (a venue's or a campaign's own website) are left
 * alone on purpose and load from where they are.
 */
export const RESIZABLE_IMAGE_HOSTS = [
  {
    hostname: "oqnratorzgejmjqzyubi.supabase.co",
    pathPrefix: "/storage/v1/object/public/",
  },
  { hostname: "images.squarespace-cdn.com", pathPrefix: "/content/" },
  { hostname: "static1.squarespace.com", pathPrefix: "/static/" },
  { hostname: "can2-prod.s3.amazonaws.com", pathPrefix: "/events/photos/" },
  { hostname: "mobilizeamerica.imgix.net", pathPrefix: "/uploads/" },
] as const;

export function isResizable(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    RESIZABLE_IMAGE_HOSTS.some(
      (h) => url.hostname === h.hostname && url.pathname.startsWith(h.pathPrefix)
    )
  );
}
