"use client";

export function AdminSignOutButton() {
  return (
    // Signing out is a server route, not a page, so it needs a full request.
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a
      href="/admin/logout"
      className="text-mip-gray-500 hover:text-mip-purple underline underline-offset-4"
    >
      Sign out
    </a>
  );
}
