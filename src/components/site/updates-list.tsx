import Link from "next/link";
import { SmartImg } from "@/components/ui/smart-img";
import { formatPageDate } from "@/components/site/page-view";
import { pageTextExcerpt } from "@/lib/site/html";
import type { UpdateListItem } from "@/lib/site/pages";

/** Updates, newest first, as shown on /updates. */
export function UpdatesList({ updates }: { updates: UpdateListItem[] }) {
  return (
    <ul className="mt-10 divide-y divide-mip-gray-200 border-t border-mip-gray-200">
      {updates.map((update, index) => {
        const excerpt =
          update.summary || pageTextExcerpt(update.body_html, 200);
        return (
          <li key={update.id} className="py-7">
            <article className="flex flex-col-reverse gap-4 sm:flex-row sm:items-start sm:gap-6">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-mip-gray-700">
                  <time dateTime={update.published_at}>
                    {formatPageDate(update.published_at)}
                  </time>
                </p>
                <h2 className="mip-heading mt-1 text-2xl leading-tight">
                  <Link
                    href={`/updates/${update.slug}`}
                    className="hover:underline underline-offset-4"
                    style={{ color: "var(--color-mip-purple)" }}
                  >
                    {update.title}
                  </Link>
                </h2>
                {excerpt && (
                  <p className="mt-2 leading-relaxed text-mip-gray-900">
                    {excerpt}
                  </p>
                )}
              </div>
              {update.hero_image_url && (
                <SmartImg
                  src={update.hero_image_url}
                  // The headline beside it already names the post.
                  alt=""
                  sizes="(min-width: 640px) 200px, 100vw"
                  priority={index === 0}
                  className="block w-full sm:w-[200px] shrink-0 h-auto"
                  style={{
                    aspectRatio: "3 / 2",
                    objectFit: "cover",
                    borderRadius: "var(--radius-button)",
                    backgroundColor: "var(--color-mip-gray-100)",
                  }}
                />
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}
