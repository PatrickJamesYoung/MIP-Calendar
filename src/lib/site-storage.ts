import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Storage for images used on website pages (lead images and images placed
 * in the body). Same pattern as gear-storage.ts: a public bucket created on
 * first use, written only through the service-role client after an admin
 * check in the calling action.
 */

const BUCKET_NAME = "site-images";
export const SITE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const SITE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

let bucketEnsured = false;

async function ensureSiteImagesBucket(): Promise<void> {
  if (bucketEnsured) return;
  const supabase = createAdminClient();
  const { data: buckets } = await supabase.storage.listBuckets();
  if (!buckets?.some((b) => b.name === BUCKET_NAME)) {
    const { error } = await supabase.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: SITE_IMAGE_MAX_BYTES,
      allowedMimeTypes: SITE_IMAGE_TYPES,
    });
    if (error && !error.message.toLowerCase().includes("already exists")) {
      throw new Error(`Could not create image storage: ${error.message}`);
    }
  }
  bucketEnsured = true;
}

function extensionFromMime(mime: string): string | null {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return null;
  }
}

/** Folder-safe version of a page address or other label. */
export function storageScope(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "misc"
  );
}

/**
 * Upload one image and return its public address. Every upload gets a new
 * path, so a stored address always points at the same picture.
 */
export async function uploadSiteImage(file: File, scope: string): Promise<string> {
  const ext = extensionFromMime(file.type);
  if (!ext) throw new Error("Use a JPG, PNG, WEBP, or GIF image.");
  await ensureSiteImagesBucket();
  const supabase = createAdminClient();
  const random = Math.random().toString(36).slice(2, 8);
  const path = `pages/${storageScope(scope)}/${Date.now()}-${random}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(`Image upload failed: ${error.message}`);
  return supabase.storage.from(BUCKET_NAME).getPublicUrl(path).data.publicUrl;
}
