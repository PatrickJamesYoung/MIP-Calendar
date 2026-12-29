import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { SitePageList, type SiteListFilter, type SiteListRow } from "./site-page-list";

export const dynamic = "force-dynamic";

export default async function AdminSiteIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  await requireAdmin();
  const { show } = await searchParams;
  const filter: SiteListFilter = show === "updates" || show === "archived" ? show : "pages";

  const supabase = await createClient();
  const [{ data, error }, { data: draftRows }] = await Promise.all([
    supabase
      .from("site_pages")
      .select("id,kind,slug,title,status,updated_at")
      .order("updated_at", { ascending: false })
      .limit(500),
    supabase.from("site_page_drafts").select("page_id"),
  ]);

  const withDraft = new Set((draftRows ?? []).map((d) => d.page_id as string));
  const all = ((data ?? []) as Omit<SiteListRow, "hasPendingDraft">[]).map((row) => ({
    ...row,
    hasPendingDraft: withDraft.has(row.id),
  }));

  return (
    <SitePageList
      all={all}
      filter={filter}
      loadError={error?.message}
      publicSiteLive={NEW_SITE_ENABLED}
    />
  );
}
