import Link from "next/link";
import { SmartImg } from "@/components/ui/smart-img";
import { pageTextExcerpt } from "@/lib/site/html";
import type { UpdateListItem } from "@/lib/site/pages";

const TIME_ZONE = "America/New_York";

function yearOf(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, year: "numeric" }).format(new Date(iso));
}

function dayOf(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, month: "short", day: "numeric" }).format(
    new Date(iso)
  );
}

/** Splits updates, already newest first, into runs that share a year. */
export function groupUpdatesByYear<T extends { published_at: string }>(
  updates: T[]
): { year: string; updates: T[] }[] {
  const groups: { year: string; updates: T[] }[] = [];
  for (const update of updates) {
    const year = yearOf(update.published_at);
    const last = groups[groups.length - 1];
    if (last && last.year === year) last.updates.push(update);
    else groups.push({ year, updates: [update] });
  }
  return groups;
}

/** Updates, newest first and grouped by year, as shown on /updates. */
export function UpdatesList({ updates }: { updates: UpdateListItem[] }) {
  const groups = groupUpdatesByYear(updates);
  return (
    <div className="updates">
      {groups.map((group, groupIndex) => (
        <section key={group.year} className="updates-year" aria-labelledby={`updates-${group.year}`}>
          <h2 id={`updates-${group.year}`} className="updates-year-label">
            <span>{group.year}</span>
          </h2>
          <ul>
            {group.updates.map((update, index) => {
              const excerpt = update.summary || pageTextExcerpt(update.body_html, 200);
              return (
                <li key={update.id}>
                  <article className="updates-item">
                    <time dateTime={update.published_at}>{dayOf(update.published_at)}</time>
                    <div className="updates-item-text">
                      <h3>
                        <Link href={`/updates/${update.slug}`}>{update.title}</Link>
                      </h3>
                      {excerpt && <p>{excerpt}</p>}
                    </div>
                    {update.hero_image_url && (
                      <SmartImg
                        src={update.hero_image_url}
                        // The headline beside it already names the post.
                        alt=""
                        sizes="160px"
                        priority={groupIndex === 0 && index === 0}
                        className="updates-item-photo"
                      />
                    )}
                  </article>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
