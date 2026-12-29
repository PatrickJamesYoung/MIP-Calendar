import type { Metadata } from "next";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { DaybookPublicView } from "@/components/daybook/public-view";
import { loadDaybookPage } from "@/lib/daybook/public-data";

// Always read fresh: a new edition should appear the moment its draft passes.
export const dynamic = "force-dynamic";

const DESCRIPTION =
  "A morning briefing for organizers in Washington, DC: movement actions and events, Congress, the courts, the White House and local government.";

export const metadata: Metadata = {
  title: "DC Daybook — Movement Infrastructure Project",
  description: DESCRIPTION,
  openGraph: { title: "DC Daybook", description: DESCRIPTION, type: "website" },
};

export default async function DaybookPage() {
  const data = (await loadDaybookPage(null))!;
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
