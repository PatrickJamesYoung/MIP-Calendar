import { SpacePage, spaceMetadata } from "./space-page";

export const dynamic = "force-dynamic";

export const metadata = spaceMetadata;

/** The rooms, at their address on the new site (see layout.tsx). */
export default function SpaceRoute() {
  return <SpacePage />;
}
