import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { DaybookPublicView } from "@/components/daybook/public-view";
import { isIsoDate } from "@/lib/daybook/note";
import { editionHeading, editionName } from "@/lib/daybook/public";
import { loadDaybookPage } from "@/lib/daybook/public-data";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ date: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { date } = await params;
  const data = isIsoDate(date) ? await loadDaybookPage(date) : null;
  if (!data?.current) return { title: "DC Daybook — Movement Infrastructure Project" };
  const title = `${editionName(data.current.edition)}: ${editionHeading(data.current)}`;
  return {
    title: `${title} — Movement Infrastructure Project`,
    openGraph: { title, type: "article" },
  };
}

export default async function DaybookDatePage({ params }: Props) {
  const { date } = await params;
  if (!isIsoDate(date)) notFound();
  const data = await loadDaybookPage(date);
  if (!data) notFound();
  return (
    <div className="min-h-screen flex flex-col">
      <MipSiteHeader />
      <div className="flex-1">
        <DaybookPublicView data={data} basePath="/daybook" />
      </div>
      <SiteFooter />
    </div>
  );
}
