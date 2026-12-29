import type { NextConfig } from "next";
import { RESIZABLE_IMAGE_HOSTS } from "./src/lib/image-hosts";

const nextConfig: NextConfig = {
  // Share-card images read their fonts from disk at request time; make sure
  // the font files ship with those serverless functions.
  outputFileTracingIncludes: {
    "/e/[slug]/og.png": ["./src/app/og/fonts/*.ttf"],
    "/og/[card]": ["./src/app/og/fonts/*.ttf"],
  },
  images: {
    // Only the hosts listed in src/lib/image-hosts.ts go through the image
    // optimizer; everything else is served from its original address.
    remotePatterns: RESIZABLE_IMAGE_HOSTS.map((h) => ({
      protocol: "https" as const,
      hostname: h.hostname,
      pathname: `${h.pathPrefix}**`,
    })),
    deviceSizes: [640, 828, 1200, 1920],
    imageSizes: [96, 160, 256, 384],
    qualities: [75],
    // Uploaded photos never change in place (each upload gets a new path),
    // so resized copies can be cached for a month.
    minimumCacheTTL: 60 * 60 * 24 * 31,
  },
  experimental: {
    serverActions: {
      // Allow up to 6 MB uploads (5 MB image + form overhead) to support
      // event image uploads on the public /submit form.
      bodySizeLimit: "6mb",
    },
  },
  async headers() {
    // The /embed route is designed to be iframed from
    // movementinfrastructureproject.org (and its subdomains). Explicitly
    // permit those origins in frame-ancestors, plus 'self' for local
    // preview. All other origins are blocked.
    return [
      {
        source: "/embed/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'self' https://movementinfrastructureproject.org https://*.movementinfrastructureproject.org https://www.movementinfrastructureproject.org;",
          },
        ],
      },
      {
        source: "/embed",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'self' https://movementinfrastructureproject.org https://*.movementinfrastructureproject.org https://www.movementinfrastructureproject.org;",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
