"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SPACE_PHOTOS, spacePhotoSrc } from "./space-photos";
import styles from "./space-extras.module.css";

/**
 * A row of photos of the building that scrolls sideways. Touch screens
 * swipe it; keyboards focus the row and use the arrow keys; the Previous
 * and Next buttons move it about one screen at a time. There is no
 * carousel library: the row is a plain scroll area with CSS scroll snap.
 *
 * Only the first photo loads straight away; the rest wait until they are
 * scrolled near, so the top of the page stays light on phones.
 */
export function SpaceGallery() {
  const rowRef = useRef<HTMLUListElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const update = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    setAtStart(row.scrollLeft <= 2);
    setAtEnd(row.scrollLeft + row.clientWidth >= row.scrollWidth - 2);
  }, []);

  useEffect(() => {
    update();
    const row = rowRef.current;
    if (!row) return;
    row.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      row.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [update]);

  const move = (direction: 1 | -1) => {
    const row = rowRef.current;
    if (!row) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollBy({
      left: direction * Math.max(row.clientWidth * 0.8, 200),
      behavior: reduce ? "auto" : "smooth",
    });
  };

  return (
    <section className={styles.gallery} aria-labelledby="space-photos-title">
      <div className={styles.galleryHead}>
        <h2 id="space-photos-title" className={styles.galleryTitle}>
          Inside 33 Grant Circle
        </h2>
        <p className={styles.galleryCount}>{SPACE_PHOTOS.length} Photos</p>
        <div className={styles.galleryNav}>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => move(-1)}
            disabled={atStart}
            aria-controls="space-photo-row"
          >
            <ChevronLeft aria-hidden="true" size={22} />
            <span className={styles.srOnly}>Previous Photos</span>
          </button>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => move(1)}
            disabled={atEnd}
            aria-controls="space-photo-row"
          >
            <ChevronRight aria-hidden="true" size={22} />
            <span className={styles.srOnly}>Next Photos</span>
          </button>
        </div>
      </div>
      {/* The row itself can take focus so keyboard users can scroll it
          with the arrow keys. */}
      <ul
        id="space-photo-row"
        ref={rowRef}
        className={styles.row}
        tabIndex={0}
        aria-label="Photos of the building, scrolls sideways"
      >
        {SPACE_PHOTOS.map((photo, i) => (
          <li key={photo.file} className={styles.item}>
            {/* eslint-disable-next-line @next/next/no-img-element -- plain
                files at two fixed sizes; no image service needed */}
            <img
              src={spacePhotoSrc(photo, 360)}
              srcSet={`${spacePhotoSrc(photo, 360)} ${photo.w}w, ${spacePhotoSrc(photo, 720)} ${photo.w * 2}w`}
              sizes={`(min-width: 700px) ${Math.round((photo.w * 280) / 360)}px, ${Math.round((photo.w * 200) / 360)}px`}
              width={photo.w}
              height={360}
              alt={photo.alt}
              loading={i === 0 ? "eager" : "lazy"}
              decoding="async"
              fetchPriority="low"
              className={styles.photo}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Links such as /space#space-use-agreements point below the room list,
 * which arrives a moment after the rest of the page and pushes the target
 * down. This sits at the end of the room list, so it runs once the list is
 * in, and moves the page to the linked section if it is not already there.
 */
export function ScrollToHashWhenReady({ ids }: { ids: string[] }) {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!ids.includes(id)) return;
    const el = document.getElementById(id);
    if (!el) return;
    const frame = requestAnimationFrame(() => {
      const top = el.getBoundingClientRect().top;
      if (Math.abs(top) > 40) el.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [ids]);
  return null;
}
