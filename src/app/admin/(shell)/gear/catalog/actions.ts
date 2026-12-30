"use server";

import { adminFormAction } from "@/lib/admin/action";
import { requireAdmin } from "@/lib/auth";
import { uploadGearImage } from "@/lib/gear-storage";
import { GEAR_DESCRIPTION_MAX } from "./limits";

const ALLOWED_UNITS = ["per_event", "per_day"] as const;
type Unit = (typeof ALLOWED_UNITS)[number];

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function stringField(form: FormData, key: string, opts?: { max?: number }): string | null {
  if (!form.has(key)) return null;
  const raw = String(form.get(key) ?? "").trim();
  if (raw === "") return null;
  return opts?.max ? raw.slice(0, opts.max) : raw;
}

function requiredString(form: FormData, key: string, label: string): string {
  const v = stringField(form, key);
  if (!v) throw new Error(`${label} is required`);
  return v;
}

function numberField(form: FormData, key: string, opts: { min?: number; max?: number } = {}): number | null {
  if (!form.has(key)) return null;
  const raw = String(form.get(key) ?? "").trim();
  if (raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${key} must be a number`);
  if (opts.min !== undefined && n < opts.min) throw new Error(`${key} must be ≥ ${opts.min}`);
  if (opts.max !== undefined && n > opts.max) throw new Error(`${key} must be ≤ ${opts.max}`);
  return n;
}

function unitField(form: FormData): Unit {
  const raw = String(form.get("unit") ?? "per_event").trim();
  if (!(ALLOWED_UNITS as readonly string[]).includes(raw)) {
    throw new Error(`unit must be one of: ${ALLOWED_UNITS.join(", ")}`);
  }
  return raw as Unit;
}

export const createGearItem = adminFormAction(
  async ({ supabase }, formData) => {
    const name = requiredString(formData, "name", "Name");
    const slug = stringField(formData, "slug") ?? slugify(name);
    const quantity_total = numberField(formData, "quantity_total", { min: 0 }) ?? 1;
    const suggested_contribution =
      numberField(formData, "suggested_contribution", { min: 0 }) ?? 0;

    const patch = {
      name,
      slug,
      category: stringField(formData, "category"),
      quantity_total,
      suggested_contribution,
      unit: unitField(formData),
      short_description: stringField(formData, "short_description", { max: GEAR_DESCRIPTION_MAX }),
      how_to_use_url: stringField(formData, "how_to_use_url"),
      photo_url: stringField(formData, "photo_url"),
      active: formData.get("active") === "on",
      sort_order: numberField(formData, "sort_order", { min: 0 }) ?? 0,
      follow_up_question: stringField(formData, "follow_up_question", { max: 500 }),
      requires_electricity: formData.get("requires_electricity") === "on",
    };

    const { error } = await supabase.from("gear_items").insert(patch);
    if (error) throw new Error(`Failed to create item: ${error.message}`);
  },
  {
    name: "createGearItem",
    revalidate: "/admin/gear/catalog",
    audit: (formData) => ({
      action: "gear_item.create",
      entityType: "gear_item",
      // gear_items.id is DB-generated; log the human-readable slug + name
      // in the diff jsonb instead. audit_log.entity_id is a uuid column,
      // so we can't stuff the slug in there.
      diff: {
        slug: stringField(formData, "slug"),
        name: stringField(formData, "name"),
      },
    }),
  },
);

export const updateGearItem = adminFormAction(
  async ({ supabase }, formData) => {
    const id = requiredString(formData, "id", "id");

    const patch: Record<string, unknown> = {};
    const stringFields: [string, { max?: number } | undefined][] = [
      ["name", undefined],
      ["slug", undefined],
      ["category", undefined],
      ["short_description", { max: GEAR_DESCRIPTION_MAX }],
      ["how_to_use_url", undefined],
      ["photo_url", undefined],
      ["follow_up_question", { max: 500 }],
    ];
    for (const [f, opts] of stringFields) {
      if (formData.has(f)) patch[f] = stringField(formData, f, opts);
    }
    if (formData.has("quantity_total"))
      patch.quantity_total = numberField(formData, "quantity_total", { min: 0 }) ?? 1;
    if (formData.has("suggested_contribution"))
      patch.suggested_contribution =
        numberField(formData, "suggested_contribution", { min: 0 }) ?? 0;
    if (formData.has("unit")) patch.unit = unitField(formData);
    if (formData.has("sort_order"))
      patch.sort_order = numberField(formData, "sort_order", { min: 0 }) ?? 0;
    // Checkboxes: absent = false, "on" = true. Include every time so the form
    // can uncheck as well as check.
    patch.active = formData.get("active") === "on";
    patch.requires_electricity = formData.get("requires_electricity") === "on";
    patch.updated_at = new Date().toISOString();

    const { error } = await supabase.from("gear_items").update(patch).eq("id", id);
    if (error) throw new Error(`Failed to update item: ${error.message}`);
  },
  {
    name: "updateGearItem",
    revalidate: "/admin/gear/catalog",
    audit: (formData) => ({
      action: "gear_item.update",
      entityType: "gear_item",
      entityId: stringField(formData, "id"),
    }),
  },
);

export const toggleGearItemActive = adminFormAction(
  async ({ supabase }, formData) => {
    const id = requiredString(formData, "id", "id");
    const nextActive = formData.get("next_active") === "true";

    const { error } = await supabase
      .from("gear_items")
      .update({ active: nextActive, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(`Failed to toggle item: ${error.message}`);
  },
  {
    name: "toggleGearItemActive",
    revalidate: "/admin/gear/catalog",
    audit: (formData) => ({
      action: "gear_item.toggle_active",
      entityType: "gear_item",
      entityId: stringField(formData, "id"),
      diff: { next_active: formData.get("next_active") === "true" },
    }),
  },
);

export const deleteGearItem = adminFormAction(
  async ({ supabase }, formData) => {
    const id = requiredString(formData, "id", "id");
    const { error } = await supabase.from("gear_items").delete().eq("id", id);
    if (error) throw new Error(`Failed to delete item: ${error.message}`);
  },
  {
    name: "deleteGearItem",
    revalidate: "/admin/gear/catalog",
    audit: (formData) => ({
      action: "gear_item.delete",
      entityType: "gear_item",
      entityId: stringField(formData, "id"),
    }),
  },
);

export type UploadGearImageResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

/**
 * Upload a gear item photo. Called from a client component via a form
 * action. Returns the public URL on success so the caller can write it
 * into the photo_url text field. Does not persist anything to gear_items
 * on its own — the URL is saved via the normal create/update flow.
 *
 * Uses the raw `requireAdmin` guard (not adminFormAction) because it
 * already returns a typed useFormState-style result and does no
 * revalidation of its own.
 */
export async function uploadGearImageAction(
  _prev: UploadGearImageResult | null,
  formData: FormData
): Promise<UploadGearImageResult> {
  try {
    await requireAdmin();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, error: "No file selected." };
    }
    if (file.size > 5 * 1024 * 1024) {
      return { ok: false, error: "Image is larger than 5\u00A0MB." };
    }
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowed.includes(file.type)) {
      return {
        ok: false,
        error: "Unsupported file type. Use JPG, PNG, WEBP, or GIF.",
      };
    }
    // Scope path by slug when the form provides one, else by a generic label.
    const scope =
      (formData.get("slug") as string | null)?.trim() ||
      (formData.get("name") as string | null)?.trim() ||
      "upload";
    const url = await uploadGearImage(file, scope);
    return { ok: true, url };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
