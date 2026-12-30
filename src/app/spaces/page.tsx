import { SpacePage, spaceMetadata } from "@/app/space/space-page";

/**
 * The rooms page at its address on the live site today.
 *
 * Once the new site is switched on, src/proxy.ts forwards /spaces to
 * /space before this file is reached. After cutover this folder can go.
 */

export const dynamic = "force-dynamic";

export const metadata = spaceMetadata;

export default function SpacesRoute() {
  return <SpacePage />;
}
