/**
 * GET /api/reservation-tasks/sync
 *
 * Vercel cron, every 15 minutes. Creates any missing Macro task for gear and
 * space requests and retries writes that failed. Normally does nothing: new
 * requests and admin changes sync right away.
 */
import { NextResponse } from "next/server";
import { syncAllTasks } from "@/lib/reservation-tasks/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ ok: false, error: "cron-secret-not-configured" }, { status: 500 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await syncAllTasks();
    const ok = result.errors.length === 0;
    if (!ok) console.error("[reservation-tasks] sync", result.errors);
    return NextResponse.json({ ok, ...result }, { status: ok ? 200 : 500 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
