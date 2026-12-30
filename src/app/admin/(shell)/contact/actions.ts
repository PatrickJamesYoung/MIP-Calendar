"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const input = z.object({
  id: z.string().uuid(),
  status: z.enum(["new", "handled", "spam"]),
});

/** Moves a message between New, Handled and Spam, with the admin's own rights. */
export async function setContactStatus(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const { id, status } = input.parse({ id: formData.get("id"), status: formData.get("status") });
  const isNew = status === "new";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contact_messages")
    .update({
      status,
      handled_by: isNew ? null : admin.id,
      handled_at: isNew ? null : new Date().toISOString(),
    })
    .eq("id", id)
    .select("id");
  if (error) throw new Error(`Could not update the message: ${error.message}`);
  if (!data?.length) throw new Error("That message was not found.");
  revalidatePath("/admin/contact");
}
