"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { markStepDone } from "@/lib/reservation-tasks/sync";
import { STEPS } from "@/lib/reservation-tasks/plan";

const input = z.object({
  kind: z.enum(["gear", "spaces"]),
  reservation_id: z.uuid(),
  human_id: z.string().min(1).max(80),
  step: z.enum(STEPS),
});

export async function completeReservationTask(formData: FormData) {
  const admin = await requireAdmin();
  const v = input.parse(Object.fromEntries(formData));
  await markStepDone(v.kind, v.reservation_id, v.step, admin.email);
  revalidatePath(`/admin/${v.kind}/${v.human_id}`);
  revalidatePath(`/admin/invoices/${v.kind}/${v.human_id}`);
}
