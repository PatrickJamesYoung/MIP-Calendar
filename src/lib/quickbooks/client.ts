import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const db = () => createAdminClient();

/** Database-backed lock (qbo_locks) so two admins cannot act on one invoice at once. */
export async function withLock<T>(resource: string, fn: () => Promise<T>): Promise<T> {
  const owner = randomUUID();
  const { data, error } = await db().rpc("qbo_acquire_lock", { p_resource: resource, p_owner: owner });
  if (error || !data) throw new Error("Another invoice operation is running. Wait a moment and try again.");
  try { return await fn(); }
  finally { await db().from("qbo_locks").delete().eq("resource", resource).eq("owner", owner); }
}
