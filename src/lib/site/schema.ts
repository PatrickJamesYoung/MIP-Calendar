import { z } from "zod";
import { isResizable } from "@/lib/image-hosts";
import {
  SITE_SLUG_MAX_LEN,
  isReservedSlug,
  isValidSiteSlug,
} from "./slug";

/**
 * Validation for the website page editor. The limits mirror the check
 * constraints in supabase/migrations/0400_site_pages.sql, so a value that
 * passes here is accepted by the database.
 */

export const SEO_TITLE_MAX = 70;
export const SEO_DESCRIPTION_MAX = 200;
export const SUMMARY_MAX = 300;

const emptyToNull = (s: string | undefined) => (s && s.trim() ? s.trim() : null);

export const pageKindSchema = z.enum(["page", "update"]);

/** Title and body: the part of a page that goes through draft and publish. */
export const pageContentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the page a title")
    .max(200, "Keep the title to 200 characters or fewer"),
  body_html: z.string().max(500_000, "The page is too long to save").default(""),
});

/** True for an image address this site will store and resize. */
function isSiteImageUrl(value: string): boolean {
  try {
    return isResizable(new URL(value));
  } catch {
    return false;
  }
}

/** Address and search settings. These take effect as soon as they are saved. */
export const pageSettingsSchema = z
  .object({
    kind: pageKindSchema,
    slug: z
      .string()
      .trim()
      .min(1, "Give the page an address")
      .max(
        SITE_SLUG_MAX_LEN,
        `Keep the address to ${SITE_SLUG_MAX_LEN} characters or fewer`
      )
      .refine(isValidSiteSlug, {
        message: "Use lowercase letters, numbers, and hyphens only",
      }),
    summary: z
      .string()
      .max(SUMMARY_MAX, `Keep the summary to ${SUMMARY_MAX} characters or fewer`)
      .optional()
      .transform(emptyToNull),
    seo_title: z
      .string()
      .max(SEO_TITLE_MAX, `Keep the search title to ${SEO_TITLE_MAX} characters or fewer`)
      .optional()
      .transform(emptyToNull),
    seo_description: z
      .string()
      .max(
        SEO_DESCRIPTION_MAX,
        `Keep the search description to ${SEO_DESCRIPTION_MAX} characters or fewer`
      )
      .optional()
      .transform(emptyToNull),
    hero_image_url: z.string().optional().transform(emptyToNull),
    hero_image_alt: z
      .string()
      .max(300, "Keep the image description to 300 characters or fewer")
      .optional()
      .transform(emptyToNull),
    noindex: z.boolean().default(false),
  })
  .superRefine((value, ctx) => {
    if (isValidSiteSlug(value.slug) && isReservedSlug(value.kind, value.slug)) {
      ctx.addIssue({
        code: "custom",
        path: ["slug"],
        message: `"/${value.slug}" is already used by another part of the site`,
      });
    }
    if (value.hero_image_url && !isSiteImageUrl(value.hero_image_url)) {
      ctx.addIssue({
        code: "custom",
        path: ["hero_image_url"],
        message: "Upload the image here rather than linking to another site",
      });
    }
    if (value.hero_image_url && !value.hero_image_alt) {
      ctx.addIssue({
        code: "custom",
        path: ["hero_image_alt"],
        message: "Describe the image for people who cannot see it",
      });
    }
  });

export type PageContentInput = z.infer<typeof pageContentSchema>;
export type PageSettingsInput = z.infer<typeof pageSettingsSchema>;

/** First message per field, for showing next to the inputs. */
export function fieldErrorsFrom(
  issues: { path: PropertyKey[]; message: string }[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join(".");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
