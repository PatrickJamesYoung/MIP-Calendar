import { notFound } from "next/navigation";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";

/**
 * /space and /space/reserve only exist once the new site is switched on;
 * until then the rooms stay at /spaces. The check is here rather than in
 * the pages because a layout sits outside the loading skeleton, so the
 * answer is a real 404 and not a "not found" message sent with a 200.
 */
export default function SpaceLayout({ children }: { children: React.ReactNode }) {
  if (!NEW_SITE_ENABLED) notFound();
  return children;
}
