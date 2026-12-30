import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { createClient } from "@/lib/supabase/server";
import { setContactStatus } from "./actions";

export const dynamic = "force-dynamic";

const LIMIT = 200;
const TABS = [
  { status: "new", label: "New" },
  { status: "handled", label: "Handled" },
  { status: "spam", label: "Spam" },
] as const;
type Status = (typeof TABS)[number]["status"];

interface Row {
  id: string;
  name: string;
  email: string;
  message: string;
  created_at: string;
}

const when = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  dateStyle: "medium",
  timeStyle: "short",
});

export default async function AdminContactPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  await requireAdmin();
  if (!NEW_SITE_ENABLED) notFound();
  const { show } = await searchParams;
  const status: Status = TABS.find((t) => t.status === show)?.status ?? "new";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contact_messages")
    .select("id,name,email,message,created_at")
    .eq("status", status)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  const rows = (data ?? []) as Row[];

  return (
    <div>
      <h1
        className="mip-heading text-2xl mip-double-underline inline-block pb-1"
        style={{ color: "var(--color-mip-purple)" }}
      >
        Contact Messages
      </h1>

      <nav aria-label="Message status" className="mt-6 flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <Link
            key={tab.status}
            href={tab.status === "new" ? "/admin/contact" : `/admin/contact?show=${tab.status}`}
            aria-current={tab.status === status ? "page" : undefined}
            className={`inline-flex min-h-11 items-center px-3 mip-button-text ${
              tab.status === status
                ? "bg-mip-purple text-mip-white"
                : "text-mip-gray-700 hover:bg-mip-gray-100"
            }`}
            style={{ borderRadius: "var(--radius-button)" }}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {error ? (
        <p role="alert" className="mt-8 border border-red-200 bg-red-50 p-4 text-red-800">
          Messages could not be loaded: {error.message}
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-8 border border-dashed border-mip-gray-300 p-8 text-center text-mip-gray-700">
          No {status === "spam" ? "spam" : `${status} messages`}.
        </p>
      ) : (
        <ul className="mt-6 space-y-4">
          {rows.map((row) => (
            <li
              key={row.id}
              className="border border-mip-gray-300 bg-mip-white p-4"
              style={{ borderRadius: "var(--radius-button)" }}
            >
              <h2 className="font-semibold [overflow-wrap:anywhere]">{row.name}</h2>
              <p className="text-sm text-mip-gray-700 [overflow-wrap:anywhere]">
                <a className="underline" href={`mailto:${encodeURIComponent(row.email)}`}>
                  {row.email}
                </a>
                {", "}
                <time dateTime={row.created_at}>{when.format(new Date(row.created_at))}</time>
              </p>
              <p className="mt-3 whitespace-pre-wrap [overflow-wrap:anywhere]">{row.message}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {TABS.filter((tab) => tab.status !== status).map((tab) => (
                  <form key={tab.status} action={setContactStatus}>
                    <input type="hidden" name="id" value={row.id} />
                    <input type="hidden" name="status" value={tab.status} />
                    <button
                      type="submit"
                      aria-label={`Move message from ${row.name} to ${tab.label}`}
                      className="min-h-11 border border-mip-gray-300 px-3 mip-button-text hover:border-mip-purple"
                      style={{ borderRadius: "var(--radius-button)" }}
                    >
                      Move to {tab.label}
                    </button>
                  </form>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.length === LIMIT && (
        <p className="mt-4 text-sm text-mip-gray-700">Showing the latest {LIMIT} messages.</p>
      )}
    </div>
  );
}
