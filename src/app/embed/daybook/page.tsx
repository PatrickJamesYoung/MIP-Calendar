import type { Metadata } from "next";
import { DaybookPublicView } from "@/components/daybook/public-view";
import { EmbedHeightReporter } from "@/components/daybook/embed-height";
import { loadDaybookPage } from "@/lib/daybook/public-data";

// Frame-friendly copy of /daybook with no site header or footer, for placing
// on movementinfrastructureproject.org.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "DC Daybook",
  description: "Embed view of the DC Daybook.",
  robots: { index: false, follow: false },
};

export default async function EmbedDaybookPage() {
  const data = (await loadDaybookPage(null))!;
  return (
    <>
      <DaybookPublicView data={data} basePath="/embed/daybook" embedded />
      <EmbedHeightReporter />
    </>
  );
}
