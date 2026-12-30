import {
  ReserveSpacePage,
  reserveSpaceMetadata,
  type ReserveSpaceSearchParams,
} from "./reserve-page";

export const dynamic = "force-dynamic";

export const metadata = reserveSpaceMetadata;

export default function ReserveSpaceRoute({
  searchParams,
}: {
  searchParams: ReserveSpaceSearchParams;
}) {
  return <ReserveSpacePage searchParams={searchParams} />;
}
