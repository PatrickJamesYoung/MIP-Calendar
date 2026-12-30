"use client";

import { useEffect, useRef } from "react";
import Script from "next/script";

/** The parts of Cloudflare's script used here, including its small layout. */
interface TurnstileApi {
  render: (
    el: HTMLElement,
    opts: {
      sitekey: string;
      size?: "normal" | "compact";
      callback: (token: string) => void;
      "error-callback"?: () => void;
      "expired-callback"?: () => void;
    }
  ) => string;
  remove: (widgetId: string) => void;
}

function api(): TurnstileApi | undefined {
  return (window as unknown as { turnstile?: TurnstileApi }).turnstile;
}

/** The standard box is 300px wide; narrower columns get the compact one. */
const STANDARD_WIDTH = 300;

/**
 * Cloudflare's spam check. Change `key` on this component to start a fresh
 * check: each token works only once.
 */
export function TurnstileCheck({
  siteKey,
  onToken,
}: {
  siteKey: string;
  onToken: (token: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let widget: string | null = null;
    const tryRender = () => {
      const turnstile = api();
      if (widget !== null || !turnstile || !box.current) return;
      widget = turnstile.render(box.current, {
        sitekey: siteKey,
        size: box.current.clientWidth < STANDARD_WIDTH ? "compact" : "normal",
        callback: onToken,
        "expired-callback": () => onToken(""),
        "error-callback": () => onToken(""),
      });
      clearInterval(timer);
    };
    const timer = setInterval(tryRender, 300);
    tryRender();
    return () => {
      clearInterval(timer);
      if (widget !== null) api()?.remove(widget);
    };
  }, [siteKey, onToken]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="lazyOnload"
      />
      {/* The box is 65px tall; holding the space keeps the button from jumping. */}
      <div ref={box} style={{ minHeight: 65 }} />
    </>
  );
}
