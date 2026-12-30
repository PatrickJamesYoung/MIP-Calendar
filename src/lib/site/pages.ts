import { createPublicClient } from "@/lib/supabase/public";
import type { PageKind } from "./slug";

/**
 * Public reads of website pages. Everything here goes through the
 * site_pages_public view with the anonymous key, so only published pages
 * can come back and unpublished text is out of reach by construction.
 */

export interface PublicPage {
  id: string;
  kind: PageKind;
  slug: string;
  title: string;
  body_html: string;
  summary: string | null;
  seo_title: string | null;
  seo_description: string | null;
  hero_image_url: string | null;
  hero_image_alt: string | null;
  published_at: string;
  updated_at: string;
  noindex: boolean;
}

const PAGE_COLUMNS =
  "id,kind,slug,title,body_html,summary,seo_title,seo_description,hero_image_url,hero_image_alt,published_at,updated_at,noindex";

export async function getPublishedPage(
  kind: PageKind,
  slug: string
): Promise<PublicPage | null> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("site_pages_public")
    .select(PAGE_COLUMNS)
    .eq("kind", kind)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Could not load the page: ${error.message}`);
  return (data as PublicPage | null) ?? null;
}

export type UpdateListItem = Pick<
  PublicPage,
  "id" | "slug" | "title" | "summary" | "body_html" | "hero_image_url" | "hero_image_alt" | "published_at"
>;

export async function listPublishedUpdates(limit = 50): Promise<UpdateListItem[]> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("site_pages_public")
    .select("id,slug,title,summary,body_html,hero_image_url,hero_image_alt,published_at")
    .eq("kind", "update")
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load updates: ${error.message}`);
  return (data ?? []) as UpdateListItem[];
}

export type UpdateLink = Pick<PublicPage, "id" | "slug" | "title" | "published_at">;

/** The newest updates as links (no body text), for "More Updates" beside a post. */
export async function listUpdateLinks(limit = 4): Promise<UpdateLink[]> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("site_pages_public")
    .select("id,slug,title,published_at")
    .eq("kind", "update")
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load updates: ${error.message}`);
  return (data ?? []) as UpdateLink[];
}
