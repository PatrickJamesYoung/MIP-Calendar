import {
  ReserveSpacePage,
  reserveSpaceMetadata,
  type ReserveSpaceSearchParams,
} from "@/app/space/reserve/reserve-page";

/** See ../page.tsx: the live address until the new site is switched on. */

export const dynamic = "force-dynamic";

export const metadata = reserveSpaceMetadata;

export default function ReserveSpacesRoute({
  searchParams,
}: {
  searchParams: ReserveSpaceSearchParams;
}) {
  return <ReserveSpacePage searchParams={searchParams} />;
}
