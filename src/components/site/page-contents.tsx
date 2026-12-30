"use client";

import { useEffect, useState } from "react";
import type { PageSection } from "@/lib/site/outline";

/** How far down the screen a heading may be and still count as the section being read. */
const READING_LINE_PX = 160;

/**
 * "On This Page": links to a long page's sections. Works as plain links
 * without scripts; with them, the section on screen is marked as you read.
 */
export function PageContents({ sections }: { sections: PageSection[] }) {
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      let active: string | null = null;
      let last: HTMLElement | null = null;
      for (const section of sections) {
        const heading = document.getElementById(section.id);
        if (!heading) continue;
        last = heading;
        if (heading.getBoundingClientRect().top <= READING_LINE_PX) active = section.id;
      }
      // A short last section never reaches the top of the screen. Once the
      // end of the text is in view, that is the section being read.
      const article = last?.closest("article");
      if (last && article && article.getBoundingClientRect().bottom <= window.innerHeight) {
        active = last.id;
      }
      setCurrent(active);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [sections]);

  return (
    <nav id="page-contents" className="page-side page-contents" aria-labelledby="page-contents-heading">
      <h2 id="page-contents-heading" className="page-side-heading">
        On This Page
      </h2>
      <ol>
        {sections.map((section) => (
          <li key={section.id}>
            <a href={`#${section.id}`} aria-current={current === section.id ? "location" : undefined}>
              {section.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
