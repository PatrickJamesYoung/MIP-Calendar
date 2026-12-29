/**
 * How a page's state is described to editors, and what a save does.
 *
 * A page that has never been published keeps its working copy in
 * site_pages itself. Once a page is live, further edits are held in
 * site_page_drafts until someone publishes them, so the public copy never
 * changes by accident.
 */

export type PageStatus = "draft" | "published" | "archived";

export type DisplayStatus =
  | "draft"
  | "published"
  | "published-with-changes"
  | "archived";

export function displayStatus(
  status: PageStatus,
  hasPendingDraft: boolean
): DisplayStatus {
  if (status === "published") {
    return hasPendingDraft ? "published-with-changes" : "published";
  }
  return status;
}

export const DISPLAY_STATUS_LABEL: Record<DisplayStatus, string> = {
  draft: "Draft",
  published: "Published",
  "published-with-changes": "Published, with unpublished changes",
  archived: "Archived",
};

export type ContentIntent = "save-draft" | "publish";

/** What a content save has to do, in order. */
export type ContentStep =
  | { op: "update-page"; setPublished: boolean }
  | { op: "upsert-pending-draft" }
  | { op: "delete-pending-draft" };

/**
 * @param status  Current status of the page.
 * @param intent  Which button was pressed.
 */
export function planContentSave(
  status: PageStatus,
  intent: ContentIntent
): ContentStep[] {
  if (intent === "publish") {
    // The page row takes the new text and becomes (or stays) public, and any
    // held-back draft is now out of date.
    return [
      { op: "update-page", setPublished: true },
      { op: "delete-pending-draft" },
    ];
  }
  if (status === "published") {
    // Keep the public copy as it is; hold the edit to one side.
    return [{ op: "upsert-pending-draft" }];
  }
  // Not public, so the page row is the working copy.
  return [{ op: "update-page", setPublished: false }];
}
