"use client";

/**
 * Body editor for website pages and updates.
 *
 * Like the wiki editor it writes HTML into a hidden input, so the form
 * around it stays an ordinary server-action form. It differs where public
 * pages need it to:
 *  - no Heading 1 (the page title is the page's only top-level heading)
 *  - links open in the same tab
 *  - images are uploaded to our own storage and need a description
 *  - the text is styled with the same rules visitors see (.page-prose)
 */

import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Link } from "@tiptap/extension-link";
import { Image } from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extension-placeholder";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableHeader } from "@tiptap/extension-table-header";
import { TableCell } from "@tiptap/extension-table-cell";
import { useEffect, useId, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Undo2,
  Redo2,
  Link as LinkIcon,
  Minus,
  Table as TableIcon,
  ImagePlus,
} from "lucide-react";
import { isResizable } from "@/lib/image-hosts";

export type UploadImage = (
  formData: FormData
) => Promise<{ ok: true; url: string } | { ok: false; error: string }>;

type Panel = null | "link" | "image";

function isOurImage(src: string | null): boolean {
  if (!src) return false;
  try {
    return isResizable(new URL(src));
  } catch {
    return false;
  }
}

/** Pasted pictures from other sites would vanish on save; drop them up front. */
function dropForeignImages(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("img").forEach((img) => {
    if (!isOurImage(img.getAttribute("src"))) img.remove();
  });
  return doc.body.innerHTML;
}

function imageSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const probe = new window.Image();
    probe.onload = () => {
      resolve({ width: probe.naturalWidth, height: probe.naturalHeight });
      URL.revokeObjectURL(url);
    };
    probe.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    probe.src = url;
  });
}

export function PageBodyEditor({
  name,
  initialHtml,
  uploadImage,
  uploadScope,
  onDirty,
  labelledBy,
}: {
  name: string;
  initialHtml: string;
  uploadImage: UploadImage;
  /** Folder label for uploads, normally the page address. */
  uploadScope: string;
  onDirty?: () => void;
  labelledBy?: string;
}) {
  const [html, setHtml] = useState(initialHtml);
  const [panel, setPanel] = useState<Panel>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: false,
        heading: { levels: [2, 3, 4] },
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: null, target: null },
      }),
      Image.configure({ allowBase64: false }),
      Placeholder.configure({
        placeholder: "Write the page here. Use the buttons above for headings, lists, links, and images.",
      }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: initialHtml || "",
    immediatelyRender: false,
    // The toolbar shows what is active at the cursor, so it has to redraw
    // when the cursor moves, not only when the text changes.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: "page-prose min-h-[420px] focus:outline-none px-5 py-4",
        role: "textbox",
        "aria-multiline": "true",
        ...(labelledBy ? { "aria-labelledby": labelledBy } : { "aria-label": "Page text" }),
      },
      transformPastedHTML: dropForeignImages,
    },
    onUpdate: ({ editor }) => {
      setHtml(editor.getHTML());
      onDirty?.();
    },
  });

  return (
    <div
      className="border border-mip-gray-300 bg-white focus-within:border-mip-purple"
      style={{ borderRadius: "var(--radius-button)" }}
    >
      <Toolbar editor={editor} panel={panel} setPanel={setPanel} />
      {editor && panel === "link" && <LinkPanel editor={editor} close={() => setPanel(null)} />}
      {editor && panel === "image" && (
        <ImagePanel
          editor={editor}
          close={() => setPanel(null)}
          uploadImage={uploadImage}
          uploadScope={uploadScope}
        />
      )}
      <EditorContent editor={editor} />
      <input type="hidden" name={name} value={html} />
    </div>
  );
}

/**
 * Height of the page's sticky header, so the toolbar can stay just below it
 * while a long page scrolls. Measured rather than assumed: the admin header
 * changes height with screen width.
 */
function useStickyHeaderHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const header = document.querySelector<HTMLElement>("header.sticky");
    if (!header) return;
    const observer = new ResizeObserver(() => setHeight(Math.round(header.getBoundingClientRect().height)));
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return height;
}

function Toolbar({
  editor,
  panel,
  setPanel,
}: {
  editor: Editor | null;
  panel: Panel;
  setPanel: (panel: Panel) => void;
}) {
  const headerHeight = useStickyHeaderHeight();
  if (!editor) {
    return <div className="h-[52px] border-b border-mip-gray-200 bg-mip-gray-50" />;
  }
  const toggle = (next: Exclude<Panel, null>) => setPanel(panel === next ? null : next);

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="sticky z-10 flex flex-wrap items-center gap-1 border-b border-mip-gray-200 bg-mip-gray-50 px-2 py-2"
      style={{ top: headerHeight, borderRadius: "var(--radius-button) var(--radius-button) 0 0" }}
    >
      <ToolButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        active={editor.isActive("heading", { level: 2 })}
        title="Section heading"
      >
        <Heading2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        active={editor.isActive("heading", { level: 3 })}
        title="Smaller heading"
      >
        <Heading3 className="h-4 w-4" />
      </ToolButton>
      <Divider />
      <ToolButton
        onClick={() => editor.chain().focus().toggleBold().run()}
        active={editor.isActive("bold")}
        title="Bold"
      >
        <Bold className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        onClick={() => editor.chain().focus().toggleItalic().run()}
        active={editor.isActive("italic")}
        title="Italic"
      >
        <Italic className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        onClick={() => toggle("link")}
        active={editor.isActive("link") || panel === "link"}
        expanded={panel === "link"}
        title="Link"
      >
        <LinkIcon className="h-4 w-4" />
      </ToolButton>
      <Divider />
      <ToolButton
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        active={editor.isActive("bulletList")}
        title="Bulleted list"
      >
        <List className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        active={editor.isActive("orderedList")}
        title="Numbered list"
      >
        <ListOrdered className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        active={editor.isActive("blockquote")}
        title="Quote"
      >
        <Quote className="h-4 w-4" />
      </ToolButton>
      <Divider />
      <ToolButton
        onClick={() => toggle("image")}
        active={editor.isActive("image") || panel === "image"}
        expanded={panel === "image"}
        title={editor.isActive("image") ? "Image description" : "Add image"}
      >
        <ImagePlus className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        onClick={() =>
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        }
        title="Add table"
      >
        <TableIcon className="h-4 w-4" />
      </ToolButton>
      <ToolButton onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Divider line">
        <Minus className="h-4 w-4" />
      </ToolButton>
      <Divider />
      <ToolButton
        onClick={() => editor.chain().focus().undo().run()}
        disabled={!editor.can().undo()}
        title="Undo"
      >
        <Undo2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        onClick={() => editor.chain().focus().redo().run()}
        disabled={!editor.can().redo()}
        title="Redo"
      >
        <Redo2 className="h-4 w-4" />
      </ToolButton>
    </div>
  );
}

const fieldClass =
  "w-full border border-mip-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-mip-purple";
const fieldStyle = { borderRadius: "var(--radius-button)" };

function LinkPanel({ editor, close }: { editor: Editor; close: () => void }) {
  const id = useId();
  const current = (editor.getAttributes("link").href as string | undefined) ?? "";
  const [url, setUrl] = useState(current);
  const [error, setError] = useState("");

  function apply() {
    const value = url.trim();
    if (!value) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      close();
      return;
    }
    if (!/^(https?:\/\/|mailto:|tel:|\/)/i.test(value)) {
      setError("Start with https://, or with / for a page on this site.");
      return;
    }
    if (editor.state.selection.empty && !editor.isActive("link")) {
      setError("Select the words to turn into a link first.");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: value }).run();
    close();
  }

  return (
    <div className="border-b border-mip-gray-200 bg-mip-gray-50 px-3 py-3">
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-mip-gray-700">
        Link address
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          type="text"
          inputMode="url"
          value={url}
          autoFocus
          onChange={(e) => {
            setUrl(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply();
            }
            if (e.key === "Escape") close();
          }}
          placeholder="https://… or /gear"
          aria-describedby={error ? `${id}-error` : undefined}
          aria-invalid={error ? true : undefined}
          className={`${fieldClass} min-w-[220px] flex-1`}
          style={fieldStyle}
        />
        <PanelButton onClick={apply} primary>
          {current ? "Update link" : "Add link"}
        </PanelButton>
        {current && (
          <PanelButton
            onClick={() => {
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
              close();
            }}
          >
            Remove link
          </PanelButton>
        )}
        <PanelButton onClick={close}>Cancel</PanelButton>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}

function ImagePanel({
  editor,
  close,
  uploadImage,
  uploadScope,
}: {
  editor: Editor;
  close: () => void;
  uploadImage: UploadImage;
  uploadScope: string;
}) {
  const id = useId();
  const editing = editor.isActive("image");
  const [alt, setAlt] = useState(
    editing ? ((editor.getAttributes("image").alt as string | null) ?? "") : ""
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function insert() {
    const description = alt.trim();
    if (!description) {
      setError("Describe the image for people who cannot see it.");
      return;
    }
    if (editing) {
      editor.chain().focus().updateAttributes("image", { alt: description }).run();
      close();
      return;
    }
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("Choose an image first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const size = await imageSize(file);
      const formData = new FormData();
      formData.set("file", file);
      formData.set("scope", uploadScope);
      const result = await uploadImage(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      editor
        .chain()
        .focus()
        .setImage({
          src: result.url,
          alt: description,
          ...(size ? { width: size.width, height: size.height } : {}),
        })
        .run();
      close();
    } catch {
      setError("The upload did not finish. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-b border-mip-gray-200 bg-mip-gray-50 px-3 py-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {!editing && (
          <div>
            <label htmlFor={`${id}-file`} className="mb-1 block text-xs font-semibold text-mip-gray-700">
              Image file (JPG, PNG, WEBP, or GIF, up to 5 MB)
            </label>
            <input
              id={`${id}-file`}
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={() => setError("")}
              className="block w-full text-sm file:mr-3 file:border-0 file:bg-mip-gray-200 file:px-3 file:py-2 file:text-sm file:font-semibold"
            />
          </div>
        )}
        <div className={editing ? "sm:col-span-2" : undefined}>
          <label htmlFor={`${id}-alt`} className="mb-1 block text-xs font-semibold text-mip-gray-700">
            Description, read aloud to people who cannot see the image
          </label>
          <input
            id={`${id}-alt`}
            type="text"
            value={alt}
            maxLength={300}
            autoFocus={editing}
            onChange={(e) => {
              setAlt(e.target.value);
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void insert();
              }
              if (e.key === "Escape") close();
            }}
            placeholder="Volunteers loading speakers into a van"
            className={fieldClass}
            style={fieldStyle}
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <PanelButton onClick={() => void insert()} primary disabled={busy}>
          {busy ? "Uploading…" : editing ? "Save description" : "Add image"}
        </PanelButton>
        <PanelButton onClick={close} disabled={busy}>
          Cancel
        </PanelButton>
        {error && (
          <p role="alert" className="text-xs text-rose-700">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function PanelButton({
  onClick,
  children,
  primary = false,
  disabled = false,
}: {
  onClick: () => void;
  children: React.ReactNode;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`px-3 py-2 text-sm font-semibold disabled:opacity-60 ${
        primary
          ? "bg-mip-purple text-mip-white"
          : "border border-mip-gray-300 bg-white text-mip-gray-900 hover:bg-mip-gray-100"
      }`}
      style={fieldStyle}
    >
      {children}
    </button>
  );
}

function ToolButton({
  onClick,
  active = false,
  expanded,
  disabled = false,
  title,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={expanded === undefined ? active : undefined}
      aria-expanded={expanded}
      className={`inline-flex h-9 w-9 items-center justify-center transition-colors disabled:opacity-40 ${
        active ? "bg-mip-purple text-mip-white" : "text-mip-gray-900 hover:bg-mip-gray-200"
      }`}
      style={fieldStyle}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div aria-hidden="true" className="mx-1 h-5 w-px bg-mip-gray-300" />;
}
