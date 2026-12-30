"use client";

import { useSyncExternalStore } from "react";
import { Pause, Play } from "lucide-react";

/**
 * The pause button for the slow drift of the homepage collage.
 *
 * Anything that moves on its own for more than five seconds needs a way to
 * stop it, so the collage only starts drifting once this button is working
 * (`data-ready`), and it holds still while `data-paused` is set. The styles
 * that read those two attributes are in site.css under "motion".
 *
 * The choice is remembered on this device. Visitors who have asked their
 * device to reduce motion never see the drift or this button.
 */

const STORAGE_KEY = "mip-hero-motion";
const CHANGED = "mip-hero-motion-changed";

function readPaused(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "paused";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

const neverChanges = () => () => {};

export function HeroMotionToggle() {
  const ready = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
  const paused = useSyncExternalStore(subscribe, readPaused, () => false);

  function toggle() {
    try {
      if (paused) window.localStorage.removeItem(STORAGE_KEY);
      else window.localStorage.setItem(STORAGE_KEY, "paused");
    } catch {
      // Private browsing can refuse storage; the button then does nothing.
    }
    window.dispatchEvent(new Event(CHANGED));
  }

  return (
    <button
      type="button"
      className="home-hero-pause"
      data-ready={ready ? "" : undefined}
      data-paused={paused ? "" : undefined}
      onClick={toggle}
    >
      {paused ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />}
      <span className="sr-only">
        {paused ? "Play the moving background" : "Pause the moving background"}
      </span>
    </button>
  );
}
