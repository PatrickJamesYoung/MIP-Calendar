"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ExternalLink, Eye } from "lucide-react";
import { PageBodyEditor } from "@/components/admin/site/page-body-editor";
import { SEO_DESCRIPTION_MAX, SEO_TITLE_MAX, SUMMARY_MAX } from "@/lib/site/schema";
import { pagePath, type PageKind } from "@/lib/site/slug";
import {
  DISPLAY_STATUS_LABEL,
  displayStatus,
  type DisplayStatus,
  type PageStatus,
} from "@/lib/site/status";
import type { UploadImage } from "@/components/admin/site/page-body-editor";
import type { SiteActionState } from "./actions";

export interface EditorPage {
  id: string;
  kind: PageKind;
  slug: string;
  status: PageStatus;
  /** Public copy (or the working copy, when the page is not public). */
  title: string;
  body_html: string;
  summary: string | null;
  seo_title: string | null;
  seo_description: string | null;
  hero_image_url: string | null;
  hero_image_alt: string | null;
  noindex: boolean;
  published_at: string | null;
  updated_at: string;
}

export interface PendingDraft {
  title: string;
  body_html: string;
  updated_at: string;
}

type State = SiteActionState | undefined;
type FormAction = (prev: State, formData: FormData) => Promise<SiteActionState>;

/** The server actions the editor calls; passed in by the page that hosts it. */
export interface PageEditorActions {
  saveContent: FormAction;
  saveSettings: FormAction;
  changeStatus: FormAction;
  uploadImage: UploadImage;
}

const labelClass = "mb-1 block text-sm font-semibold text-mip-gray-900";
const hintClass = "mt-1 text-xs text-mip-gray-700";
const inputClass =
  "w-full border border-mip-gray-300 bg-white px-3 py-2 text-base focus:outline-none focus:border-mip-purple";
const radius = { borderRadius: "var(--radius-button)" };

const STATUS_STYLE: Record<DisplayStatus, { bg: string; fg: string }> = {
  draft: { bg: "var(--color-mip-gray-200)", fg: "var(--color-mip-gray-900)" },
  published: { bg: "var(--color-mip-purple)", fg: "var(--color-mip-white)" },
  "published-with-changes": { bg: "var(--color-mip-yellow)", fg: "var(--color-mip-purple)" },
  archived: { bg: "var(--color-mip-gray-700)", fg: "var(--color-mip-white)" },
};

export function StatusBadge({ status }: { status: DisplayStatus }) {
  return (
    <span
      className="inline-block px-2 py-0.5 text-xs font-bold"
      style={{
        backgroundColor: STATUS_STYLE[status].bg,
        color: STATUS_STYLE[status].fg,
        borderRadius: "var(--radius-button)",
      }}
    >
      {DISPLAY_STATUS_LABEL[status]}
    </span>
  );
}

export function PageEditor({
  page,
  pending,
  publicSiteLive,
  actions,
}: {
  page: EditorPage;
  pending: PendingDraft | null;
  actions: PageEditorActions;
  /** False while the new site is still hidden from the public. */
  publicSiteLive: boolean;
}) {
  const [contentState, contentAction] = useActionState<State, FormData>(
    actions.saveContent,
    undefined
  );
  const [settingsState, settingsAction] = useActionState<State, FormData>(
    actions.saveSettings,
    undefined
  );
  const [statusState, statusAction] = useActionState<State, FormData>(
    actions.changeStatus,
    undefined
  );

  const shown = displayStatus(page.status, pending !== null);
  const path = pagePath(page.kind, page.slug);
  const noun = page.kind === "update" ? "update" : "page";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <StatusBadge status={shown} />
        <code className="text-sm text-mip-gray-700">{path}</code>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
          <Link
            href={`/admin/site/${page.id}/preview`}
            target="_blank"
            className="inline-flex items-center gap-1.5 py-1 text-sm font-semibold underline underline-offset-4"
            style={{ color: "var(--color-mip-purple)" }}
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            Preview saved {pending ? "draft" : "version"}
            <span className="sr-only"> (opens in a new tab)</span>
          </Link>
          {page.status === "published" && (
            <Link
              href={path}
              target="_blank"
              className="inline-flex items-center gap-1.5 py-1 text-sm font-semibold underline underline-offset-4"
              style={{ color: "var(--color-mip-purple)" }}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              View published {noun}
              <span className="sr-only"> (opens in a new tab)</span>
            </Link>
          )}
        </span>
      </div>

      {!publicSiteLive && (
        <p
          className="border border-mip-gray-300 bg-mip-gray-50 px-4 py-3 text-sm text-mip-gray-900"
          style={radius}
        >
          The new website is not switched on for the public yet. Publishing here gets a {noun}{" "}
          ready; visitors will not see it until launch.
        </p>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <ContentForm
          // Remount with fresh text whenever the page changes state, for
          // example after "Discard changes" or the first draft of a live page.
          key={`${page.status}:${pending ? "draft" : "none"}`}
          page={page}
          pending={pending}
          state={contentState}
          action={contentAction}
          uploadImage={actions.uploadImage}
        />

        <div className="space-y-8">
          <SettingsForm
            page={page}
            state={settingsState}
            action={settingsAction}
            uploadImage={actions.uploadImage}
          />
          <StatusPanel
            page={page}
            hasPending={pending !== null}
            state={statusState}
            action={statusAction}
          />
        </div>
      </div>
    </div>
  );
}

/** Ask before leaving the page while a form has edits that were not saved. */
function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}

export function Notice({ state }: { state: State }) {
  if (!state) return null;
  return state.ok ? (
    <p
      role="status"
      className="border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
      style={radius}
    >
      {state.message}
    </p>
  ) : (
    <p
      role="alert"
      className="border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900"
      style={radius}
    >
      {state.error}
    </p>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm text-rose-700">
      {message}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Title and text
// ---------------------------------------------------------------------------

function ContentForm({
  page,
  pending,
  state,
  action,
  uploadImage,
}: {
  page: EditorPage;
  pending: PendingDraft | null;
  state: State;
  action: (formData: FormData) => void;
  uploadImage: UploadImage;
}) {
  const id = useId();
  const [isPending, startTransition] = useTransition();
  const [dirty, setDirty] = useState(false);
  useLeaveWarning(dirty);
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const live = page.status === "published";

  return (
    <form
      action={(formData) =>
        startTransition(() => {
          action(formData);
          setDirty(false);
        })
      }
      onChange={() => setDirty(true)}
      className="min-w-0 space-y-5"
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`} className="sr-only">
        Title and text
      </h2>
      <input type="hidden" name="id" value={page.id} />

      {live && pending && (
        <p
          className="border px-4 py-3 text-sm"
          style={{
            ...radius,
            borderColor: "var(--color-mip-purple)",
            backgroundColor: "color-mix(in srgb, var(--color-mip-yellow) 25%, white)",
            color: "var(--color-mip-purple)",
          }}
        >
          You are editing a saved draft. Visitors still see the version published before it.
        </p>
      )}

      <div>
        <label htmlFor={`${id}-title`} className={labelClass}>
          Title
        </label>
        <input
          id={`${id}-title`}
          name="title"
          type="text"
          defaultValue={pending?.title ?? page.title}
          required
          maxLength={200}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? `${id}-title-error` : undefined}
          className={`${inputClass} text-lg font-semibold`}
          style={radius}
        />
        <FieldError id={`${id}-title-error`} message={errors.title} />
      </div>

      <div>
        <p id={`${id}-body-label`} className={labelClass}>
          Text
        </p>
        <PageBodyEditor
          name="body_html"
          initialHtml={pending?.body_html ?? page.body_html}
          uploadImage={uploadImage}
          uploadScope={page.slug}
          onDirty={() => setDirty(true)}
          labelledBy={`${id}-body-label`}
        />
        <FieldError id={`${id}-body-error`} message={errors.body_html} />
      </div>

      <div
        className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-3 border-t border-mip-gray-200 bg-mip-white px-1 py-3"
      >
        <button
          type="submit"
          name="intent"
          value="save-draft"
          disabled={isPending}
          className="border border-mip-purple bg-white px-4 py-2 mip-button-text disabled:opacity-60"
          style={{ ...radius, color: "var(--color-mip-purple)" }}
        >
          Save draft
        </button>
        <button
          type="submit"
          name="intent"
          value="publish"
          disabled={isPending}
          className="px-4 py-2 mip-button-text disabled:opacity-60"
          style={{
            ...radius,
            backgroundColor: "var(--color-mip-purple)",
            color: "var(--color-mip-white)",
          }}
        >
          {live ? "Publish changes" : "Publish"}
        </button>
        <span className="text-sm text-mip-gray-700" aria-live="polite">
          {isPending ? "Saving…" : dirty ? "Unsaved changes" : ""}
        </span>
        <div className="basis-full sm:basis-auto sm:ml-auto">{!dirty && <Notice state={state} />}</div>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Address, summary, search, lead image
// ---------------------------------------------------------------------------

function Counter({ value, max }: { value: string; max: number }) {
  const over = value.length > max;
  return (
    <span className={over ? "font-semibold text-rose-700" : "text-mip-gray-700"}>
      {value.length} of {max}
    </span>
  );
}

function SettingsForm({
  page,
  state,
  action,
  uploadImage,
}: {
  page: EditorPage;
  state: State;
  action: (formData: FormData) => void;
  uploadImage: UploadImage;
}) {
  const id = useId();
  const [isPending, startTransition] = useTransition();
  const [dirty, setDirty] = useState(false);
  useLeaveWarning(dirty);
  const [slug, setSlug] = useState(page.slug);
  const [summary, setSummary] = useState(page.summary ?? "");
  const [seoTitle, setSeoTitle] = useState(page.seo_title ?? "");
  const [seoDescription, setSeoDescription] = useState(page.seo_description ?? "");
  const [heroUrl, setHeroUrl] = useState(page.hero_image_url ?? "");
  const [heroAlt, setHeroAlt] = useState(page.hero_image_alt ?? "");
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const prefix = page.kind === "update" ? "/updates/" : "/";
  const everPublic = page.published_at !== null;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError("");
    try {
      const formData = new FormData();
      formData.set("file", file);
      formData.set("scope", page.slug);
      const result = await uploadImage(formData);
      if (result.ok) {
        setHeroUrl(result.url);
        setDirty(true);
      } else {
        setUploadError(result.error);
      }
    } catch {
      setUploadError("The upload did not finish. Check your connection and try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <form
      action={(formData) =>
        startTransition(() => {
          action(formData);
          setDirty(false);
        })
      }
      onChange={() => setDirty(true)}
      className="space-y-5 border border-mip-gray-200 bg-mip-gray-50 p-5"
      style={radius}
      aria-labelledby={`${id}-heading`}
    >
      <div>
        <h2
          id={`${id}-heading`}
          className="mip-heading text-lg"
          style={{ color: "var(--color-mip-purple)" }}
        >
          Page settings
        </h2>
        <p className={hintClass}>
          Settings take effect as soon as you save them, including on a published{" "}
          {page.kind === "update" ? "update" : "page"}.
        </p>
      </div>
      <input type="hidden" name="id" value={page.id} />

      <div>
        <label htmlFor={`${id}-slug`} className={labelClass}>
          Address
        </label>
        <div className="flex items-center gap-1">
          <span className="font-mono text-sm text-mip-gray-700">{prefix}</span>
          <input
            id={`${id}-slug`}
            name="slug"
            type="text"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            required
            maxLength={120}
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={errors.slug ? true : undefined}
            aria-describedby={`${id}-slug-hint${errors.slug ? ` ${id}-slug-error` : ""}`}
            className={`${inputClass} min-w-0 flex-1 font-mono text-sm`}
            style={radius}
          />
        </div>
        <p id={`${id}-slug-hint`} className={hintClass}>
          Lowercase letters, numbers, and hyphens.
          {everPublic && slug !== page.slug
            ? ` The old address, ${prefix}${page.slug}, will forward here automatically.`
            : ""}
        </p>
        <FieldError id={`${id}-slug-error`} message={errors.slug} />
      </div>

      <div>
        <label htmlFor={`${id}-summary`} className={labelClass}>
          Summary
        </label>
        <textarea
          id={`${id}-summary`}
          name="summary"
          rows={3}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          aria-invalid={errors.summary ? true : undefined}
          aria-describedby={`${id}-summary-hint${errors.summary ? ` ${id}-summary-error` : ""}`}
          className={`${inputClass} text-sm`}
          style={radius}
        />
        <p id={`${id}-summary-hint`} className={hintClass}>
          One or two sentences shown under the title{page.kind === "update" ? " and in the list of updates" : ""}.{" "}
          <Counter value={summary} max={SUMMARY_MAX} />
        </p>
        <FieldError id={`${id}-summary-error`} message={errors.summary} />
      </div>

      <fieldset className="space-y-3">
        <legend className={labelClass}>Lead image</legend>
        {heroUrl ? (
          <div className="space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={heroUrl}
              alt=""
              className="block w-full"
              style={{ ...radius, aspectRatio: "16 / 9", objectFit: "cover" }}
            />
            <button
              type="button"
              onClick={() => {
                setHeroUrl("");
                setHeroAlt("");
                setDirty(true);
              }}
              className="text-sm font-semibold underline underline-offset-4"
              style={{ color: "var(--color-mip-purple)" }}
            >
              Remove image
            </button>
          </div>
        ) : (
          <p className="text-sm text-mip-gray-700">No lead image. The page starts with its title.</p>
        )}
        <input type="hidden" name="hero_image_url" value={heroUrl} />
        <div>
          <label htmlFor={`${id}-hero-file`} className="mb-1 block text-xs font-semibold text-mip-gray-700">
            {heroUrl ? "Replace with" : "Upload"} (JPG, PNG, WEBP, or GIF, up to 5 MB; wide photos work best)
          </label>
          <input
            id={`${id}-hero-file`}
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={onFile}
            disabled={uploading}
            className="block w-full text-sm file:mr-3 file:border-0 file:bg-mip-gray-200 file:px-3 file:py-2 file:text-sm file:font-semibold"
          />
          <p className="mt-1 text-sm text-mip-gray-700" aria-live="polite">
            {uploading ? "Uploading…" : ""}
          </p>
          {uploadError && (
            <p role="alert" className="mt-1 text-sm text-rose-700">
              {uploadError}
            </p>
          )}
          <FieldError id={`${id}-hero-error`} message={errors.hero_image_url} />
        </div>
        {heroUrl && (
          <div>
            <label htmlFor={`${id}-hero-alt`} className="mb-1 block text-xs font-semibold text-mip-gray-700">
              Description, read aloud to people who cannot see the image
            </label>
            <input
              id={`${id}-hero-alt`}
              name="hero_image_alt"
              type="text"
              value={heroAlt}
              onChange={(e) => setHeroAlt(e.target.value)}
              maxLength={300}
              required
              aria-invalid={errors.hero_image_alt ? true : undefined}
              aria-describedby={errors.hero_image_alt ? `${id}-hero-alt-error` : undefined}
              className={`${inputClass} text-sm`}
              style={radius}
            />
            <FieldError id={`${id}-hero-alt-error`} message={errors.hero_image_alt} />
          </div>
        )}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={labelClass}>Search and sharing</legend>
        <div>
          <label htmlFor={`${id}-seo-title`} className="mb-1 block text-xs font-semibold text-mip-gray-700">
            Title in search results
          </label>
          <input
            id={`${id}-seo-title`}
            name="seo_title"
            type="text"
            value={seoTitle}
            onChange={(e) => setSeoTitle(e.target.value)}
            aria-invalid={errors.seo_title ? true : undefined}
            aria-describedby={`${id}-seo-title-hint${errors.seo_title ? ` ${id}-seo-title-error` : ""}`}
            className={`${inputClass} text-sm`}
            style={radius}
          />
          <p id={`${id}-seo-title-hint`} className={hintClass}>
            Leave empty to use the page title. <Counter value={seoTitle} max={SEO_TITLE_MAX} />
          </p>
          <FieldError id={`${id}-seo-title-error`} message={errors.seo_title} />
        </div>
        <div>
          <label htmlFor={`${id}-seo-description`} className="mb-1 block text-xs font-semibold text-mip-gray-700">
            Description in search results
          </label>
          <textarea
            id={`${id}-seo-description`}
            name="seo_description"
            rows={3}
            value={seoDescription}
            onChange={(e) => setSeoDescription(e.target.value)}
            aria-invalid={errors.seo_description ? true : undefined}
            aria-describedby={`${id}-seo-description-hint${errors.seo_description ? ` ${id}-seo-description-error` : ""}`}
            className={`${inputClass} text-sm`}
            style={radius}
          />
          <p id={`${id}-seo-description-hint`} className={hintClass}>
            Leave empty to use the summary. <Counter value={seoDescription} max={SEO_DESCRIPTION_MAX} />
          </p>
          <FieldError id={`${id}-seo-description-error`} message={errors.seo_description} />
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 py-1.5 text-sm text-mip-gray-900">
          <input
            type="checkbox"
            name="noindex"
            defaultChecked={page.noindex}
            className="mt-0.5 h-5 w-5 shrink-0"
          />
          <span>Ask search engines not to list this {page.kind === "update" ? "update" : "page"}</span>
        </label>
      </fieldset>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isPending || uploading}
            className="px-4 py-2 mip-button-text disabled:opacity-60"
            style={{
              ...radius,
              backgroundColor: "var(--color-mip-purple)",
              color: "var(--color-mip-white)",
            }}
          >
            Save settings
          </button>
          <span className="text-sm text-mip-gray-700" aria-live="polite">
            {isPending ? "Saving…" : dirty ? "Unsaved changes" : ""}
          </span>
        </div>
        {!dirty && <Notice state={state} />}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Unpublish, archive, restore, discard, delete
// ---------------------------------------------------------------------------

function StatusPanel({
  page,
  hasPending,
  state,
  action,
}: {
  page: EditorPage;
  hasPending: boolean;
  state: State;
  action: (formData: FormData) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const noun = page.kind === "update" ? "update" : "page";

  const options: { op: string; label: string; help: string; confirm?: string }[] = [];
  if (page.status === "published" && hasPending) {
    options.push({
      op: "discard-draft",
      label: "Discard unpublished changes",
      help: "Throw away the saved draft and go back to the published version.",
      confirm: "Discard the saved draft? The published version stays as it is.",
    });
  }
  if (page.status === "published") {
    options.push({
      op: "unpublish",
      label: "Unpublish",
      help: `Take the ${noun} off the public site and keep it here as a draft.`,
      confirm: `Unpublish this ${noun}? Visitors will no longer be able to open it.`,
    });
  }
  if (page.status !== "archived") {
    options.push({
      op: "archive",
      label: "Archive",
      help: `Put the ${noun} away. It leaves the public site and the main list, and can be restored.`,
      confirm:
        page.status === "published"
          ? `Archive this ${noun}? Visitors will no longer be able to open it.`
          : undefined,
    });
  } else {
    options.push({
      op: "restore",
      label: "Restore as draft",
      help: `Bring the ${noun} back as a draft.`,
    });
  }
  if (page.published_at === null) {
    options.push({
      op: "delete",
      label: "Delete",
      help: `Remove this ${noun} for good. Only possible because it has never been published.`,
      confirm: `Delete this ${noun} for good? This cannot be undone.`,
    });
  }

  return (
    <section className="space-y-4 border border-mip-gray-200 p-5" style={radius}>
      <h2 className="mip-heading text-lg" style={{ color: "var(--color-mip-purple)" }}>
        Status
      </h2>
      <ul className="space-y-4">
        {options.map((option) => (
          <li key={option.op}>
            <form
              action={(formData) => startTransition(() => action(formData))}
              onSubmit={(e) => {
                if (option.confirm && !window.confirm(option.confirm)) e.preventDefault();
              }}
            >
              <input type="hidden" name="id" value={page.id} />
              <input type="hidden" name="op" value={option.op} />
              <button
                type="submit"
                disabled={isPending}
                className="border border-mip-gray-300 bg-white px-3 py-2 text-sm font-semibold text-mip-gray-900 hover:bg-mip-gray-100 disabled:opacity-60"
                style={radius}
              >
                {option.label}
              </button>
              <p className={hintClass}>{option.help}</p>
            </form>
          </li>
        ))}
      </ul>
      <Notice state={state} />
    </section>
  );
}
