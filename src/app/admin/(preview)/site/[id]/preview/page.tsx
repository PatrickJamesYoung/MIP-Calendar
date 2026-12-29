import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageView } from "@/components/site/page-view";
import type { PageKind } from "@/lib/site/slug";

/**
 * Admin-only preview of a page as visitors would see it, using the saved
 * draft when there is one. It sits outside the admin shell so the page is
 * framed by the public header and footer, not the admin ones.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Preview | MIP Admin",
  robots: { index: false, follow: false },
};

interface PreviewRow {
  id: string;
  kind: PageKind;
  status: string;
  title: string;
  body_html: string;
  summary: string | null;
  hero_image_url: string | null;
  hero_image_alt: string | null;
  published_at: string | null;
}

export default async function PreviewSitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: pageData }, { data: draft }] = await Promise.all([
    supabase
      .from("site_pages")
      .select("id,kind,status,title,body_html,summary,hero_image_url,hero_image_alt,published_at")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("site_page_drafts").select("title,body_html").eq("page_id", id).maybeSingle(),
  ]);
  if (!pageData) notFound();
  const page = pageData as PreviewRow;
  const pending = page.status === "published" ? draft : null;

  const what =
    page.status === "published"
      ? pending
        ? "Preview of the saved draft. Visitors see the published version until you publish these changes."
        : "Preview. This matches the published version."
      : page.status === "archived"
        ? "Preview of an archived page. Visitors cannot open it."
        : "Preview of a draft. Visitors cannot open it yet.";

  return (
    <PageView
      page={{
        ...page,
        title: pending?.title ?? page.title,
        body_html: pending?.body_html ?? page.body_html,
        // An update shows its date; before first publish, show today's.
        published_at: page.published_at ?? new Date().toISOString(),
      }}
      banner={
        <div
          role="status"
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-2 text-center text-sm font-semibold"
          style={{ backgroundColor: "var(--color-mip-yellow)", color: "var(--color-mip-purple)" }}
        >
          <span>{what}</span>
          <Link href={`/admin/site/${page.id}`} className="underline underline-offset-4">
            Back to editing
          </Link>
        </div>
      }
    />
  );
}
