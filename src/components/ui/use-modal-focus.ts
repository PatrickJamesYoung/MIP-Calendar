"use client";

import { useEffect, useRef } from "react";
import { FOCUSABLE_SELECTOR, trapTarget } from "@/lib/modal-focus";

/**
 * Keyboard behavior for a details window that opens over the page.
 *
 * While `open` is true: focus moves into the window, Tab and Shift+Tab stay
 * inside it, and Escape closes it. When the window closes, focus goes back
 * to whatever opened it, so a keyboard visitor keeps their place in the
 * list.
 *
 * Put the returned ref on the window's panel, and give that panel
 * `tabIndex={-1}`, `role="dialog"`, `aria-modal="true"` and a name.
 */
export function useModalFocus<T extends HTMLElement>(
  open: boolean,
  onClose: () => void,
) {
  const panelRef = useRef<T>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;

    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    panel.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const controls = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      const index = controls.indexOf(document.activeElement as HTMLElement);
      const target = trapTarget(controls.length, index, e.shiftKey);
      if (target === null) return;
      e.preventDefault();
      controls[target].focus();
    };
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  return panelRef;
}
