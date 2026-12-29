import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DaybookPublicView } from "@/components/daybook/public-view";
import { EmbedHeightReporter } from "@/components/daybook/embed-height";
import { isIsoDate } from "@/lib/daybook/note";
import { loadDaybookPage } from "@/lib/daybook/public-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "DC Daybook",
  description: "Embed view of the DC Daybook.",
  robots: { index: false, follow: false },
};

export default async function EmbedDaybookDatePage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!isIsoDate(date)) notFound();
  const data = await loadDaybookPage(date);
  if (!data) notFound();
  return (
    <>
      <DaybookPublicView data={data} basePath="/embed/daybook" embedded />
      <EmbedHeightReporter />
    </>
  );
}
