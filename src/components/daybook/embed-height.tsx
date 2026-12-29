"use client";

import { useEffect } from "react";

/**
 * Tells the page that embeds /embed/daybook how tall the content is, so the
 * frame can be sized to fit instead of scrolling inside itself. Harmless when
 * nothing is listening.
 */
export function EmbedHeightReporter() {
  useEffect(() => {
    if (window.parent === window) return;
    const report = () => {
      const height = Math.ceil(document.documentElement.scrollHeight);
      window.parent.postMessage({ type: "mip-daybook-height", height }, "*");
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(document.body);
    window.addEventListener("load", report);
    return () => {
      observer.disconnect();
      window.removeEventListener("load", report);
    };
  }, []);
  return null;
}
