import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { NewPageForm } from "./new-page-form";

export const dynamic = "force-dynamic";

export default async function NewSitePage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>;
}) {
  await requireAdmin();
  const { kind } = await searchParams;

  return (
    <div className="space-y-6">
      <p className="text-sm">
        <Link href="/admin/site" className="text-mip-gray-700 underline underline-offset-4 hover:text-mip-purple">
          Website
        </Link>
      </p>
      <div>
        <h1
          className="mip-heading text-2xl mip-double-underline inline-block pb-1"
          style={{ color: "var(--color-mip-purple)" }}
        >
          New page or update
        </h1>
        <p className="mt-3 text-sm text-mip-gray-700">
          This creates a draft. Nothing is shown to visitors until you publish it.
        </p>
      </div>
      <NewPageForm initialKind={kind === "update" ? "update" : "page"} />
    </div>
  );
}
