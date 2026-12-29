import { permanentRedirect } from "next/navigation";

/**
 * The calendar lives at /calendar as a standalone page with a header that
 * mirrors the parent MIP site. Keep the root URL working by redirecting to
 * it. The redirect is permanent (308) so search engines credit /calendar
 * rather than treating the root as a separate, temporary address.
 */
export default function RootPage() {
  permanentRedirect("/calendar");
}
