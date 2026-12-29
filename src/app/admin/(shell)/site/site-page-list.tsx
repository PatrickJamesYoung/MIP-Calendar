import Link from "next/link";
import { Plus } from "lucide-react";
import { pagePath, type PageKind } from "@/lib/site/slug";
import { displayStatus, type PageStatus } from "@/lib/site/status";
import { StatusBadge } from "./page-editor";

export interface SiteListRow {
  id: string;
  kind: PageKind;
  slug: string;
  title: string;
  status: PageStatus;
  updated_at: string;
  hasPendingDraft: boolean;
}

export type SiteListFilter = "pages" | "updates" | "archived";

const FILTERS: { key: SiteListFilter; label: string }[] = [
  { key: "pages", label: "Pages" },
  { key: "updates", label: "Updates" },
  { key: "archived", label: "Archived" },
];

function formatDay(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

/** The /admin/site list. Takes its rows as props; the page loads them. */
export function SitePageList({
  all,
  filter,
  loadError,
  publicSiteLive,
}: {
  all: SiteListRow[];
  filter: SiteListFilter;
  loadError?: string;
  publicSiteLive: boolean;
}) {
  const counts: Record<SiteListFilter, number> = {
    pages: all.filter((r) => r.kind === "page" && r.status !== "archived")
      .length,
    updates: all.filter((r) => r.kind === "update" && r.status !== "archived")
      .length,
    archived: all.filter((r) => r.status === "archived").length,
  };
  const rows = all
    .filter((r) =>
      filter === "archived"
        ? r.status === "archived"
        : r.status !== "archived" &&
          r.kind === (filter === "updates" ? "update" : "page"),
    )
    .sort((a, b) =>
      filter === "pages"
        ? a.title.localeCompare(b.title)
        : b.updated_at.localeCompare(a.updated_at),
    );
  const newKind = filter === "updates" ? "update" : "page";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1
            className="mip-heading text-3xl mip-double-underline inline-block pb-1"
            style={{ color: "var(--color-mip-purple)" }}
          >
            Website
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-mip-gray-700">
            The pages and updates on the MIP website. Drafts are only visible
            here; visitors see what you publish.
          </p>
        </div>
        <Link
          href={`/admin/site/new?kind=${newKind}`}
          className="inline-flex items-center gap-2 px-4 py-2 mip-button-text"
          style={{
            backgroundColor: "var(--color-mip-purple)",
            color: "var(--color-mip-white)",
            borderRadius: "var(--radius-button)",
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New {newKind}
        </Link>
      </div>

      {!publicSiteLive && (
        <p
          className="border border-mip-gray-300 bg-mip-gray-50 px-4 py-3 text-sm text-mip-gray-900"
          style={{ borderRadius: "var(--radius-button)" }}
        >
          The new website is not switched on for the public yet, so nothing here
          is visible to visitors, published or not. Use Preview on any page to
          see how it will look.
        </p>
      )}

      <nav
        aria-label="Show"
        className="flex flex-wrap gap-2 border-b border-mip-gray-200"
      >
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={
              f.key === "pages" ? "/admin/site" : `/admin/site?show=${f.key}`
            }
            aria-current={filter === f.key ? "page" : undefined}
            className="-mb-px border-b-2 px-3 py-2 text-sm font-semibold"
            style={{
              borderColor:
                filter === f.key ? "var(--color-mip-purple)" : "transparent",
              color:
                filter === f.key
                  ? "var(--color-mip-purple)"
                  : "var(--color-mip-gray-700)",
            }}
          >
            {f.label} ({counts[f.key]})
          </Link>
        ))}
      </nav>

      {loadError ? (
        <p role="alert" className="text-sm text-rose-700">
          Could not load the list: {loadError}
        </p>
      ) : rows.length === 0 ? (
        <div
          className="border border-dashed border-mip-gray-300 px-6 py-10 text-center"
          style={{ borderRadius: "var(--radius-button)" }}
        >
          <p className="text-mip-gray-900">
            {filter === "archived"
              ? "Nothing has been archived."
              : filter === "updates"
                ? "No updates yet."
                : "No pages yet."}
          </p>
          {filter !== "archived" && (
            <p className="mt-2 text-sm">
              <Link
                href={`/admin/site/new?kind=${newKind}`}
                className="font-semibold underline underline-offset-4"
                style={{ color: "var(--color-mip-purple)" }}
              >
                Start the first {newKind}
              </Link>
            </p>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-mip-gray-200 border-y border-mip-gray-200">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                href={`/admin/site/${row.id}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 py-3 hover:bg-mip-gray-50"
              >
                <span className="min-w-0 flex-1 basis-64">
                  <span className="block truncate font-semibold text-mip-gray-900">
                    {row.title}
                  </span>
                  <span className="block truncate font-mono text-xs text-mip-gray-700">
                    {pagePath(row.kind, row.slug)}
                  </span>
                </span>
                <StatusBadge
                  status={displayStatus(row.status, row.hasPendingDraft)}
                />
                <span className="whitespace-nowrap text-sm text-mip-gray-700 sm:w-44 sm:text-right">
                  Edited {formatDay(row.updated_at)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
