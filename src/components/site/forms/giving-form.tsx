"use client";

import { createElement, useEffect, useRef, useState } from "react";
import styles from "./giving-form.module.css";

const SCRIPT_ID = "givebutter-widgets";

/**
 * The Givebutter donation form, embedded in the page.
 *
 * Givebutter's script is about 280 KB, so it is fetched only once the page
 * has finished loading and the form is close to the screen. A plain link to
 * the same campaign is always there in case the form is blocked.
 */
export function GivingForm({ account, campaign }: { account: string; campaign: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"waiting" | "ready" | "failed">("waiting");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let stopped = false;

    const ready = () => !stopped && setState("ready");
    const failed = () => !stopped && setState("failed");

    const load = () => {
      if (stopped) return;
      if (customElements.get("givebutter-giving-form")) return ready();
      customElements.whenDefined("givebutter-giving-form").then(ready, failed);
      let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement("script");
        script.id = SCRIPT_ID;
        script.async = true;
        script.src = `https://widgets.givebutter.com/latest.umd.cjs?acct=${encodeURIComponent(account)}`;
        document.head.appendChild(script);
      }
      script.addEventListener("error", () => {
        // Let a later visit to the page try again.
        script?.remove();
        failed();
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        load();
      },
      { rootMargin: "50px 0px" }
    );
    const watch = () => observer.observe(el);
    if (document.readyState === "complete") watch();
    else window.addEventListener("load", watch, { once: true });

    return () => {
      stopped = true;
      observer.disconnect();
      window.removeEventListener("load", watch);
    };
  }, [account]);

  const link = `https://givebutter.com/${encodeURIComponent(campaign)}`;

  return (
    <div>
      <div ref={box} className={state === "failed" ? undefined : styles.frame}>
        {state === "waiting" && (
          <p className={styles.status} role="status">
            Loading the donation form…
          </p>
        )}
        {state === "failed" && (
          <p className={styles.status} role="alert">
            The donation form could not load here. Use the link below to give on Givebutter.
          </p>
        )}
        {state === "ready" &&
          createElement("givebutter-giving-form", { campaign, "max-width": "560px" })}
      </div>
      <p className={styles.fallback}>
        Trouble with the form? <a href={link}>Give on Givebutter instead</a>.
      </p>
    </div>
  );
}
