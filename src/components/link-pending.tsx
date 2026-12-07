"use client";

import { useLinkStatus } from "next/link";

/**
 * Must be rendered inside a next/link <Link>. Shows a pulsing dot while
 * that link's navigation is in flight, so the clicked item is visibly
 * "working" even before the new page arrives.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      className={`mip-link-pending ${pending ? "is-pending" : ""}`}
    />
  );
}
