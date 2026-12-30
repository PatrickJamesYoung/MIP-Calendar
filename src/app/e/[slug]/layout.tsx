import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getEvent } from "./get-event";

/**
 * Answers a wrong event address with a real 404.
 *
 * The page shows a loading screen while the event is read, and a response
 * that has started with the loading screen has already said "200 OK" by the
 * time the page finds there is no such event. Search engines then record the
 * wrong address as a real page. This layout sits outside the loading screen,
 * so on a first visit to an address it reads the event before anything is
 * sent and can still answer 404.
 *
 * Moving between pages inside the site (the "rsc" header) skips the wait and
 * keeps the instant loading screen; the page itself still shows Page Not
 * Found there, and no search engine sees those requests.
 */
export default async function EventLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const requestHeaders = await headers();
  if (!requestHeaders.has("rsc")) {
    const { slug } = await params;
    if (!(await getEvent(slug))) notFound();
  }
  return children;
}
