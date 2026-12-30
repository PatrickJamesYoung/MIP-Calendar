import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteHeader } from "@/components/site-header";

/**
 * Route-level loading skeletons (used by `loading.tsx` files).
 *
 * Next.js prefetches a dynamic route only down to its nearest `loading.tsx`
 * boundary, so these skeletons are what make a click change the screen
 * immediately instead of waiting on the server. Keep them static (no data,
 * no hooks) so they prefetch cheaply, and shaped like the real page so the
 * swap-in doesn't jump.
 */

function Bar({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={`mip-skeleton ${className}`} style={style} />;
}

function Status({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  );
}

/** Admin list pages: title, filter chips, table rows. */
export function AdminListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <Status>
      <div className="flex items-center justify-between gap-4">
        <Bar className="h-8 w-56" />
        <Bar className="h-9 w-32" />
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        {[64, 88, 72, 96, 80].map((w, i) => (
          <Bar key={i} className="h-8" style={{ width: w }} />
        ))}
      </div>
      <div className="mt-6 border border-mip-gray-200 rounded-lg overflow-hidden">
        <div className="bg-mip-gray-50 px-4 py-3 border-b border-mip-gray-200">
          <Bar className="h-4 w-1/3" />
        </div>
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-4 px-4 py-3 border-b border-mip-gray-100 last:border-b-0"
          >
            <Bar className="h-4 w-20" />
            <Bar className="h-4 flex-1" />
            <Bar className="h-4 w-24 hidden sm:block" />
            <Bar className="h-6 w-16" />
          </div>
        ))}
      </div>
    </Status>
  );
}

/** Admin detail pages: breadcrumb, title, main column + side panel. */
export function AdminDetailSkeleton() {
  return (
    <Status>
      <Bar className="h-4 w-40" />
      <Bar className="mt-3 h-8 w-72" />
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="border border-mip-gray-200 rounded-lg p-5 space-y-3">
              <Bar className="h-5 w-40" />
              <Bar className="h-4 w-full" />
              <Bar className="h-4 w-5/6" />
              <Bar className="h-4 w-2/3" />
            </div>
          ))}
        </div>
        <div className="border border-mip-gray-200 rounded-lg p-5 space-y-3 h-fit">
          <Bar className="h-5 w-28" />
          <Bar className="h-9 w-full" />
          <Bar className="h-9 w-full" />
        </div>
      </div>
    </Status>
  );
}

/** Public storefronts (Gear, Spaces): intro copy + card grid. */
export function PublicGridSkeleton() {
  return (
    <div className="min-h-screen flex flex-col">
      <MipSiteHeader />
      <main className="mx-auto w-full px-6 py-8 flex-1" style={{ maxWidth: "1200px" }}>
        <Status>
          <div className="max-w-3xl space-y-3">
            <Bar className="h-4 w-full" />
            <Bar className="h-4 w-11/12" />
            <Bar className="h-4 w-4/5" />
          </div>
          <Bar className="mt-8 h-10 w-full max-w-md" />
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="border border-mip-gray-200 rounded-lg overflow-hidden">
                <Bar className="h-40 w-full rounded-none" />
                <div className="p-4 space-y-2">
                  <Bar className="h-5 w-2/3" />
                  <Bar className="h-4 w-full" />
                  <Bar className="h-9 w-28 mt-3" />
                </div>
              </div>
            ))}
          </div>
        </Status>
      </main>
    </div>
  );
}

/** Public form pages (reserve, submit). */
export function PublicFormSkeleton({ header = "mip" }: { header?: "mip" | "site" }) {
  return (
    <div className="min-h-screen flex flex-col">
      {header === "mip" ? <MipSiteHeader /> : <SiteHeader />}
      <main className="mx-auto w-full px-6 py-8 flex-1" style={{ maxWidth: "900px" }}>
        <Status>
          <Bar className="h-8 w-64" />
          <Bar className="mt-3 h-4 w-full max-w-xl" />
          <div className="mt-8 space-y-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <Bar className="h-4 w-32" />
                <Bar className="h-10 w-full" />
              </div>
            ))}
            <Bar className="h-11 w-40" />
          </div>
        </Status>
      </main>
    </div>
  );
}

/** Public calendar: intro, controls, month grid. */
export function CalendarSkeleton() {
  return (
    <div className="min-h-screen flex flex-col">
      <MipSiteHeader />
      <section className="mx-auto w-full px-6 pt-10 pb-6" style={{ maxWidth: "1200px" }}>
        <Status>
          <Bar className="h-9 w-72" />
          <Bar className="mt-4 h-4 w-full max-w-2xl" />
          <Bar className="mt-2 h-4 w-full max-w-xl" />
          <div className="mt-8 flex flex-wrap items-center gap-2">
            {[80, 80, 80, 120].map((w, i) => (
              <Bar key={i} className="h-9" style={{ width: w }} />
            ))}
          </div>
          <div className="mt-4 grid grid-cols-7 gap-px border border-mip-gray-200 bg-mip-gray-200 rounded-lg overflow-hidden">
            {Array.from({ length: 35 }).map((_, i) => (
              <div key={i} className="bg-white h-20 sm:h-28 p-2 space-y-2">
                <Bar className="h-3 w-5" />
                {i % 3 === 0 && <Bar className="h-3 w-full" />}
              </div>
            ))}
          </div>
        </Status>
      </section>
    </div>
  );
}

/**
 * The calendar's event list on its own, for the loading boundary inside the
 * calendar page. Tall enough to keep the footer off screen so nothing on
 * screen moves when the events arrive.
 */
export function CalendarBodySkeleton() {
  return (
    <div className="mx-auto w-full px-6 py-6 min-h-screen" style={{ maxWidth: "1200px" }}>
      <Status>
        <div className="flex flex-wrap items-center gap-2">
          {[64, 72, 64, 72].map((w, i) => (
            <Bar key={i} className="h-9" style={{ width: w }} />
          ))}
        </div>
        <div className="mt-6 space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Bar key={i} className="h-28 w-full" />
          ))}
        </div>
      </Status>
    </div>
  );
}

/** Public event detail page. */
export function EventDetailSkeleton() {
  return (
    <div className="min-h-screen flex flex-col bg-white">
      <SiteHeader />
      <main className="flex-1 mx-auto w-full px-6 py-10" style={{ maxWidth: "900px" }}>
        <Status>
          <Bar className="h-56 w-full" />
          <Bar className="mt-6 h-9 w-3/4" />
          <Bar className="mt-3 h-5 w-1/2" />
          <div className="mt-6 space-y-2">
            <Bar className="h-4 w-full" />
            <Bar className="h-4 w-11/12" />
            <Bar className="h-4 w-4/5" />
          </div>
        </Status>
      </main>
    </div>
  );
}
