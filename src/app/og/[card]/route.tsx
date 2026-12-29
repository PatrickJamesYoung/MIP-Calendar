import { renderOgCard, type OgCard } from "@/lib/seo/og-card";

export const runtime = "nodejs";

/** Share-preview images for the calendar and its landing pages. */
const CARDS: Record<string, OgCard> = {
  calendar: {
    eyebrow: "Washington, DC",
    title: "Movement Calendar",
    lines: [
      "Actions, rallies, trainings, and community events,",
      "plus Congressional and Supreme Court schedules.",
    ],
  },
  "congressional-schedule": {
    eyebrow: "Congressional Schedule",
    accent: "#e879a1",
    title: "When the House and Senate are in session",
    lines: ["Session days for both chambers, month by month."],
  },
  "supreme-court": {
    eyebrow: "Supreme Court",
    accent: "#1e40af",
    title: "Supreme Court argument calendar",
    lines: ["Upcoming oral arguments, case names, and dockets."],
  },
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ card: string }> }
) {
  const { card } = await params;
  const spec = CARDS[card.replace(/\.png$/, "")];
  if (!spec) return new Response("Not found", { status: 404 });
  return renderOgCard(spec);
}
