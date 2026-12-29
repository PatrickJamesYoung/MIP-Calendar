"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import {
  DONATE_LINK,
  NAV_GROUPS,
  PRIMARY_LINKS,
  SUBSCRIBE_LINK,
  isCurrent,
  type NavGroup,
  type NavLink,
} from "@/lib/site-nav";

/**
 * Header for the combined MIP website.
 *
 * Desktop: the three main destinations are plain links; DC Resources and
 * About open on click (not hover) and close on Escape or a click elsewhere.
 * Phone: Calendar, Gear, Space, and Donate stay visible in a row under the
 * logo, and everything else sits behind a button labelled "Menu".
 */
export function NewSiteHeader() {
  const pathname = usePathname() ?? "/";
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuId = useId();

  const closeAll = () => {
    setOpenGroup(null);
    setMenuOpen(false);
  };

  useEffect(() => {
    if (!openGroup && !menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Return focus to whichever button opened the thing being closed.
      const opener = headerRef.current?.querySelector<HTMLElement>(
        '[aria-expanded="true"]'
      );
      setOpenGroup(null);
      setMenuOpen(false);
      opener?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) setOpenGroup(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [openGroup, menuOpen]);

  return (
    <header
      ref={headerRef}
      className="site-header relative z-40 w-full border-b border-mip-gray-200 bg-mip-white"
    >
      <a href="#content" className="site-skip-link">
        Skip to content
      </a>

      <div className="mx-auto flex max-w-[1200px] items-center gap-6 px-4 py-3 sm:px-6">
        <Link
          href="/"
          onClick={closeAll}
          aria-label="Movement Infrastructure Project home"
          className="shrink-0"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/mip-logo.png"
            alt=""
            width={89}
            height={50}
            className="block h-[46px] w-auto sm:h-[50px]"
          />
        </Link>

        {/* Desktop navigation */}
        <nav aria-label="Main" className="ml-auto hidden lg:block">
          <ul className="flex items-center gap-1">
            {PRIMARY_LINKS.map((link) => (
              <li key={link.href}>
                <HeaderLink
                  link={link}
                  current={isCurrent(link.href, pathname)}
                  onNavigate={closeAll}
                />
              </li>
            ))}
            {NAV_GROUPS.map((group) => (
              <li key={group.label} className="relative">
                <DesktopGroup
                  group={group}
                  pathname={pathname}
                  open={openGroup === group.label}
                  onToggle={() =>
                    setOpenGroup((g) => (g === group.label ? null : group.label))
                  }
                  onNavigate={closeAll}
                />
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-2 lg:gap-3">
          <Link
            href={SUBSCRIBE_LINK.href}
            onClick={closeAll}
            className="site-nav-link hidden lg:inline-flex"
          >
            {SUBSCRIBE_LINK.label}
          </Link>
          <a href={DONATE_LINK.href} className="site-donate hidden sm:inline-flex">
            {DONATE_LINK.label}
          </a>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls={menuId}
            className="site-menu-button inline-flex lg:hidden"
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden />
            ) : (
              <Menu className="h-5 w-5" aria-hidden />
            )}
            <span>{menuOpen ? "Close" : "Menu"}</span>
          </button>
        </div>
      </div>

      {/* Phone and tablet: the main destinations never hide behind the menu. */}
      <nav
        aria-label="Quick links"
        className="border-t border-mip-gray-200 lg:hidden"
      >
        <ul className="mx-auto flex max-w-[1200px] items-stretch px-2 sm:px-4">
          {PRIMARY_LINKS.map((link) => {
            const current = isCurrent(link.href, pathname);
            return (
              <li key={link.href} className="flex-1">
                <Link
                  href={link.href}
                  onClick={closeAll}
                  aria-current={current ? "page" : undefined}
                  className="site-quick-link"
                >
                  <span className="sm:hidden">{link.short ?? link.label}</span>
                  <span className="hidden sm:inline">{link.label}</span>
                </Link>
              </li>
            );
          })}
          <li className="flex-1 sm:hidden">
            <a href={DONATE_LINK.href} className="site-quick-link site-quick-donate">
              {DONATE_LINK.label}
            </a>
          </li>
        </ul>
      </nav>

      {/* Phone and tablet menu */}
      <div
        id={menuId}
        hidden={!menuOpen}
        className="border-t border-mip-gray-200 bg-mip-white lg:hidden"
      >
        <nav
          aria-label="More pages"
          className="mx-auto grid max-w-[1200px] gap-x-8 gap-y-6 px-4 py-6 sm:grid-cols-2 sm:px-6"
        >
          {NAV_GROUPS.map((group) => (
            <section key={group.label} aria-labelledby={`${menuId}-${group.label}`}>
              <h2 id={`${menuId}-${group.label}`} className="site-menu-heading">
                {group.label}
              </h2>
              <ul>
                {group.links.map((link) => (
                  <li key={link.href}>
                    <MenuLink
                      link={link}
                      current={isCurrent(link.href, pathname)}
                      onNavigate={closeAll}
                      className="site-menu-link"
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <Link
              href={SUBSCRIBE_LINK.href}
              onClick={closeAll}
              className="site-outline-button"
            >
              Subscribe to the calendar
            </Link>
            <a href={DONATE_LINK.href} className="site-donate inline-flex">
              {DONATE_LINK.label}
            </a>
          </div>
        </nav>
      </div>

      {/* Skip-link target. Focus lands here, just above the page content. */}
      <div id="content" tabIndex={-1} className="sr-only">
        Start of page content
      </div>
    </header>
  );
}

function HeaderLink({
  link,
  current,
  onNavigate,
}: {
  link: NavLink;
  current: boolean;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={link.href}
      onClick={onNavigate}
      aria-current={current ? "page" : undefined}
      className="site-nav-link inline-flex"
    >
      {link.label}
    </Link>
  );
}

function DesktopGroup({
  group,
  pathname,
  open,
  onToggle,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  open: boolean;
  onToggle: () => void;
  onNavigate: () => void;
}) {
  const panelId = useId();
  const containsCurrent = group.links.some((l) => isCurrent(l.href, pathname));
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        data-current={containsCurrent ? "true" : undefined}
        className="site-nav-link inline-flex"
      >
        {group.label}
        <ChevronDown
          className={`h-4 w-4 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      <ul id={panelId} hidden={!open} className="site-nav-panel">
        {group.links.map((link) => (
          <li key={link.href}>
            <MenuLink
              link={link}
              current={isCurrent(link.href, pathname)}
              onNavigate={onNavigate}
              className="site-panel-link"
            />
          </li>
        ))}
      </ul>
    </>
  );
}

/** A link inside a menu: internal pages use client navigation. */
function MenuLink({
  link,
  current,
  onNavigate,
  className,
}: {
  link: NavLink;
  current: boolean;
  onNavigate: () => void;
  className: string;
}) {
  if (link.href.startsWith("/")) {
    return (
      <Link
        href={link.href}
        onClick={onNavigate}
        aria-current={current ? "page" : undefined}
        className={className}
      >
        {link.label}
      </Link>
    );
  }
  return (
    <a href={link.href} onClick={onNavigate} className={className}>
      {link.label}
      {link.offsite && (
        <>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
          <span className="sr-only"> (another website)</span>
        </>
      )}
    </a>
  );
}
