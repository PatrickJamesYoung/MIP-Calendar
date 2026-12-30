"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { stepIndex } from "@/lib/site/rotate";

/**
 * The bar under the homepage hero: the events marked as featured on the
 * calendar, shown one at a time.
 *
 * With more than one event it moves to the next every few seconds. It holds
 * still while the pointer or keyboard focus is on it, stops for good once
 * the visitor presses pause or steps through by hand, and does not move on
 * its own at all for visitors who have asked their device to reduce motion.
 */

export interface FeaturedItem {
  id: string;
  title: string;
  href: string;
  /** "Sun, Jan 3 at 2:00 PM" */
  when: string;
  place: string | null;
}

/** How long each event stays up, in milliseconds. */
const DWELL_MS = 6000;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function FeaturedEvents({ items }: { items: FeaturedItem[] }) {
  const count = items.length;
  const [index, setIndex] = useState(0);
  // null until the visitor chooses; then their choice wins.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [held, setHeld] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false
  );

  const playing = chosen ?? !reducedMotion;
  const moving = count > 1 && playing && !held;
  const current = stepIndex(index, count, 0);

  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => setIndex((i) => stepIndex(i, count, 1)), DWELL_MS);
    return () => window.clearInterval(timer);
  }, [moving, count]);

  if (count === 0) return null;

  function step(by: number) {
    setChosen(false);
    setIndex((i) => stepIndex(i, count, by));
  }

  return (
    <section
      className="home-next"
      aria-labelledby="featured-heading"
      aria-roledescription={count > 1 ? "carousel" : undefined}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false);
      }}
    >
      <div className="site-wrap home-next-in">
        <h2 className="home-next-label" id="featured-heading">
          Featured Events
        </h2>
        {count > 1 && (
          <div className="home-next-ctrl">
            <button
              type="button"
              onClick={() => setChosen(!playing)}
              aria-label={playing ? "Pause featured events" : "Play featured events"}
            >
              {playing ? (
                <Pause size={18} strokeWidth={2.25} aria-hidden />
              ) : (
                <Play size={18} strokeWidth={2.25} aria-hidden />
              )}
            </button>
            <button type="button" onClick={() => step(-1)} aria-label="Previous featured event">
              <ChevronLeft size={20} strokeWidth={2.25} aria-hidden />
            </button>
            <span className="home-next-count" aria-hidden>
              {current + 1} / {count}
            </span>
            <button type="button" onClick={() => step(1)} aria-label="Next featured event">
              <ChevronRight size={20} strokeWidth={2.25} aria-hidden />
            </button>
          </div>
        )}
        <div className="home-next-slides" aria-live={moving ? "off" : "polite"} aria-atomic="true">
          {items.map((item, i) => (
            <div
              className="home-next-slide"
              key={item.id}
              data-active={i === current ? "" : undefined}
              role={count > 1 ? "group" : undefined}
              aria-roledescription={count > 1 ? "slide" : undefined}
              aria-label={count > 1 ? `${i + 1} of ${count}` : undefined}
            >
              <p className="home-next-when">{item.when}</p>
              <p className="home-next-title">
                <Link href={item.href}>{item.title}</Link>
              </p>
              {item.place && <p className="home-next-place">{item.place}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
