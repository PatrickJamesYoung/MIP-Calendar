"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Thin progress bar at the top of the viewport for in-app navigations.
 *
 * Starts the moment an internal link is clicked or a GET search form is
 * submitted (well under the 100 ms "feels instant" threshold), creeps
 * toward 85% while the server renders, then completes when the URL
 * changes. A safety timeout clears it if the navigation never commits.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlKey = `${pathname}?${searchParams.toString()}`;

  // Counter remounts the bar so each navigation restarts its animation.
  const [nav, setNav] = useState<{ id: number; done: boolean } | null>(null);
  const safety = useRef<number | undefined>(undefined);

  // When the URL commits, mark the in-flight navigation done. This is
  // React's "adjust state during render" pattern, not an effect.
  const [prevKey, setPrevKey] = useState(urlKey);
  if (prevKey !== urlKey) {
    setPrevKey(urlKey);
    if (nav && !nav.done) setNav({ ...nav, done: true });
  }

  useEffect(() => {
    function start() {
      window.clearTimeout(safety.current);
      setNav((n) => ({ id: (n?.id ?? 0) + 1, done: false }));
      // Never leave the bar stuck (same-URL submit, cancelled nav, etc.).
      safety.current = window.setTimeout(() => setNav(null), 10_000);
    }

    function onClick(e: MouseEvent) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      const a = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      if ((a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      let url: URL;
      try {
        url = new URL(a.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      // API routes (PDF, ICS) download or open files, not app pages.
      if (url.pathname.startsWith("/api/") || url.pathname.endsWith(".ics")) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        return; // hash link or same page
      }
      start();
    }

    function onSubmit(e: SubmitEvent) {
      const form = e.target as HTMLFormElement | null;
      if (!form) return;
      // Only GET search/filter forms (next/form or method="get") navigate.
      // Server-action forms show their own pending state on the button.
      const action = form.getAttribute("action") ?? "";
      const method = (form.getAttribute("method") ?? "get").toLowerCase();
      if (method !== "get" || !action.startsWith("/")) return;
      start();
    }

    // Capture phase so we see the event before next/link calls preventDefault.
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.clearTimeout(safety.current);
    };
  }, []);

  const phase = !nav ? "idle" : nav.done ? "done" : "loading";

  return (
    <div
      key={nav?.id ?? 0}
      aria-hidden="true"
      className="mip-nav-progress"
      data-phase={phase}
    />
  );
}
