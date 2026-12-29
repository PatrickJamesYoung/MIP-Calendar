"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { isReservedSlug, isValidSiteSlug, slugifyForSite, type PageKind } from "@/lib/site/slug";
import { createSitePage, type SiteActionState } from "../actions";

const labelClass = "mb-1 block text-sm font-semibold text-mip-gray-900";
const inputClass =
  "w-full border border-mip-gray-300 bg-white px-3 py-2 text-base focus:outline-none focus:border-mip-purple";
const radius = { borderRadius: "var(--radius-button)" };

export function NewPageForm({ initialKind }: { initialKind: PageKind }) {
  const [state, formAction] = useActionState<SiteActionState | undefined, FormData>(
    createSitePage,
    undefined
  );
  const [isPending, startTransition] = useTransition();
  const [kind, setKind] = useState<PageKind>(initialKind);
  const [title, setTitle] = useState("");
  const [slugRaw, setSlugRaw] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  const slug = slugTouched ? slugRaw : slugifyForSite(title);
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const prefix = kind === "update" ? "/updates/" : "/";
  const slugProblem =
    slug && !isValidSiteSlug(slug)
      ? "Use lowercase letters, numbers, and hyphens only"
      : slug && isReservedSlug(kind, slug)
        ? `"/${slug}" is already used by another part of the site`
        : "";

  return (
    <form
      action={(formData) => startTransition(() => formAction(formData))}
      className="max-w-2xl space-y-6"
    >
      {state && !state.ok && (
        <p
          role="alert"
          className="border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900"
          style={radius}
        >
          {state.error}
        </p>
      )}

      <fieldset>
        <legend className={labelClass}>What are you adding?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["page", "Page", "Lasting information, such as About or How to borrow gear."],
              ["update", "Update", "Dated news, listed newest first under Updates."],
            ] as const
          ).map(([value, name, help]) => (
            <label
              key={value}
              className="flex cursor-pointer items-start gap-3 border bg-white p-3"
              style={{
                ...radius,
                borderColor:
                  kind === value ? "var(--color-mip-purple)" : "var(--color-mip-gray-300)",
                boxShadow: kind === value ? "inset 0 0 0 1px var(--color-mip-purple)" : undefined,
              }}
            >
              <input
                type="radio"
                name="kind"
                value={value}
                checked={kind === value}
                onChange={() => setKind(value)}
                className="mt-0.5 h-5 w-5 shrink-0"
              />
              <span>
                <span className="block text-sm font-semibold text-mip-gray-900">{name}</span>
                <span className="block text-sm text-mip-gray-700">{help}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="new-title" className={labelClass}>
          Title
        </label>
        <input
          id="new-title"
          name="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={200}
          autoFocus
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? "new-title-error" : undefined}
          className={inputClass}
          style={radius}
        />
        {errors.title && (
          <p id="new-title-error" className="mt-1 text-sm text-rose-700">
            {errors.title}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="new-slug" className={labelClass}>
          Address
        </label>
        <div className="flex items-center gap-1">
          <span className="font-mono text-sm text-mip-gray-700">{prefix}</span>
          <input
            id="new-slug"
            name="slug"
            type="text"
            value={slug}
            onChange={(e) => {
              setSlugRaw(e.target.value);
              setSlugTouched(true);
            }}
            required
            maxLength={120}
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={errors.slug || slugProblem ? true : undefined}
            aria-describedby="new-slug-hint"
            className={`${inputClass} min-w-0 flex-1 font-mono text-sm`}
            style={radius}
          />
        </div>
        <p id="new-slug-hint" className="mt-1 text-sm text-mip-gray-700">
          {errors.slug || slugProblem ? (
            <span className="text-rose-700">{errors.slug || slugProblem}</span>
          ) : (
            "Filled in from the title. Lowercase letters, numbers, and hyphens. You can change it later."
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="px-4 py-2 mip-button-text disabled:opacity-60"
          style={{
            ...radius,
            backgroundColor: "var(--color-mip-purple)",
            color: "var(--color-mip-white)",
          }}
        >
          {isPending ? "Creating…" : "Create draft"}
        </button>
        <Link
          href="/admin/site"
          className="px-4 py-2 mip-button-text text-mip-gray-900 hover:bg-mip-gray-100"
          style={radius}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
