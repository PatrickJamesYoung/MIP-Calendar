import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { loadReservationInvoice } from "@/lib/quickbooks/invoices";
import { kindSchema } from "@/lib/quickbooks/model";
import { zapierConfiguration } from "@/lib/quickbooks/zapier";
import { InvoiceEditor } from "../../invoice-editor";
import { ReservationTasksPanel } from "@/components/admin/reservation-tasks-panel";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export default async function InvoicePage({ params }: { params: Promise<{ kind: string; human_id: string }> }) {
  const admin = await requireAdmin();
  const { kind: rawKind, human_id } = await params;
  const kind = kindSchema.safeParse(rawKind);
  if (!kind.success) notFound();
  let data: Awaited<ReturnType<typeof loadReservationInvoice>> | null = null;
  let error = "";
  let setupError = "";
  try { zapierConfiguration(); }
  catch (e) { setupError = (e as Error).message; }
  // Loaded even when Zapier is not configured, so saved invoices stay visible.
  try { data = await loadReservationInvoice(kind.data, human_id, admin.email); }
  catch (e) { error = (e as Error).message; }
  return <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
    <Link href={`/admin/${kind.data}/${encodeURIComponent(human_id)}`} className="text-sm underline">Back to reservation</Link>
    <div><h1 className="text-xl font-bold">Invoice for {human_id}</h1><p className="mt-1 text-sm text-neutral-600">Created in MIP QuickBooks via Zapier</p></div>
    {error && <p role="alert" className="rounded border border-red-300 bg-red-50 p-4">{error}</p>}
    {setupError && <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-4">{setupError}</p>}
    {data && <InvoiceEditor initial={data.row} enabled={!setupError} />}
    {data && <ReservationTasksPanel kind={kind.data} humanId={human_id} only="invoice"
      reservationId={(data.row.gear_reservation_id ?? data.row.spaces_reservation_id)!} />}
  </div>;
}
