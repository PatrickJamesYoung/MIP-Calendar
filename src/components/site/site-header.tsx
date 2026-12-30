"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import {
  DONATE_LINK,
  NAV_GROUPS,
  PRIMARY_LINKS,
  SUBSCRIBE_LINK,
  isCurrent,
  type NavGroup,
  type NavLink,
} from "@/lib/site-nav";

/** The menu button is shown below this width (Tailwind's `lg`). */
const DESKTOP_QUERY = "(min-width: 1024px)";

/**
 * Header for the combined MIP website.
 *
 * A Royal Violet bar with the small MIP mark (Stacked design concept).
 * Desktop: the three main destinations are plain links; DC Resources and
 * About open a full-width panel on click (not hover) and close on Escape or
 * a click elsewhere.
 * Phone and tablet: Calendar, Gear, Space, and Donate stay visible in a row
 * under the logo. "Menu" opens a full-screen list of every page, with Donate
 * fixed at the bottom of the screen.
 */
export function NewSiteHeader() {
  const pathname = usePathname() ?? "/";
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const closeAll = () => {
    setOpenGroup(null);
    setMenuOpen(false);
  };

  // Desktop panels: Escape closes and returns focus to the button that
  // opened the panel; a click outside the header closes it.
  useEffect(() => {
    if (!openGroup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const opener = headerRef.current?.querySelector<HTMLElement>(
        'button[aria-expanded="true"]'
      );
      setOpenGroup(null);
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
  }, [openGroup]);

  // Full-screen menu: the page behind it does not scroll, focus starts on
  // Close, and the menu shuts if the window is widened to the desktop layout.
  useEffect(() => {
    if (!menuOpen) return;
    const root = document.documentElement;
    root.classList.add("site-menu-open");
    closeButtonRef.current?.focus();
    const wide = window.matchMedia(DESKTOP_QUERY);
    const onWide = () => {
      if (wide.matches) setMenuOpen(false);
    };
    wide.addEventListener("change", onWide);
    return () => {
      root.classList.remove("site-menu-open");
      wide.removeEventListener("change", onWide);
    };
  }, [menuOpen]);

  const closeMenu = () => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  };

  // Keep Tab inside the open menu, and let Escape close it.
  const onOverlayKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu();
      return;
    }
    if (e.key !== "Tab") return;
    const items = overlayRef.current?.querySelectorAll<HTMLElement>("a[href], button");
    if (!items || items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <header ref={headerRef} className="site-header relative z-40 w-full">
      <a href="#content" className="site-skip-link">
        Skip to content
      </a>

      <div className="site-bar flex items-center gap-6 py-3">
        <HomeLink onNavigate={closeAll} />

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
              <li
                key={group.label}
                // Tabbing past the last link closes the panel, so it does not
                // stay open over the page the keyboard has moved on to. Only
                // acts when focus lands on something else: a click on a blank
                // part of the panel moves focus nowhere and leaves it open.
                onBlur={(e) => {
                  const next = e.relatedTarget as Node | null;
                  if (next && !e.currentTarget.contains(next)) {
                    setOpenGroup((g) => (g === group.label ? null : g));
                  }
                }}
              >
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
            ref={menuButtonRef}
            type="button"
            onClick={() => {
              setOpenGroup(null);
              setMenuOpen(true);
            }}
            aria-expanded={menuOpen}
            aria-controls={menuId}
            className="site-menu-button inline-flex lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden />
            <span>Menu</span>
          </button>
        </div>
      </div>

      {/* Phone and tablet: the main destinations never hide behind the menu. */}
      <nav aria-label="Quick links" className="site-quick lg:hidden">
        <ul className="site-bar flex items-stretch">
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

      {/* Phone and tablet: the full-screen menu */}
      <div
        id={menuId}
        ref={overlayRef}
        hidden={!menuOpen}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        onKeyDown={onOverlayKey}
        className="site-overlay"
      >
        <div className="site-bar site-overlay-top">
          <HomeLink onNavigate={closeAll} />
          <button
            ref={closeButtonRef}
            type="button"
            onClick={closeMenu}
            className="site-menu-button inline-flex"
          >
            <X className="h-5 w-5" aria-hidden />
            <span>Close</span>
          </button>
        </div>
        <nav aria-label="All pages" className="site-bar site-overlay-body">
          <ul className="site-overlay-big">
            {PRIMARY_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={closeAll}
                  aria-current={isCurrent(link.href, pathname) ? "page" : undefined}
                >
                  {link.label}
                  <ArrowRight className="h-5 w-5 shrink-0" strokeWidth={2.4} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          <div className="site-overlay-groups">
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
                  {group === NAV_GROUPS[NAV_GROUPS.length - 1] && (
                    <li>
                      <MenuLink
                        link={{ label: "Subscribe to the Calendar", href: SUBSCRIBE_LINK.href }}
                        current={isCurrent(SUBSCRIBE_LINK.href, pathname)}
                        onNavigate={closeAll}
                        className="site-menu-link"
                      />
                    </li>
                  )}
                </ul>
              </section>
            ))}
          </div>
        </nav>
        <div className="site-bar site-overlay-foot">
          <a href={DONATE_LINK.href} className="site-donate inline-flex">
            {DONATE_LINK.label}
          </a>
        </div>
      </div>

      {/* Skip-link target. Focus lands here, just above the page content. */}
      <div id="content" tabIndex={-1} className="sr-only">
        Start of page content
      </div>
    </header>
  );
}

function HomeLink({ onNavigate }: { onNavigate: () => void }) {
  return (
    <Link
      href="/"
      onClick={onNavigate}
      aria-label="Movement Infrastructure Project home"
      className="shrink-0"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/mip-logo-stacked-chartreuse-violet.svg"
        alt=""
        width={135}
        height={72}
        className="site-header-logo block w-auto"
      />
    </Link>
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
      {/* Spans the full width of the header, under the bar. */}
      <div id={panelId} hidden={!open} className="site-mega">
        <div className="site-bar site-mega-in">
          <div className="site-mega-head">
            <p className="site-mega-title">{group.label}</p>
            {group.blurb && <p>{group.blurb}</p>}
          </div>
          <ul className="site-mega-list">
            {group.links.map((link) => (
              <li key={link.href}>
                <MenuLink
                  link={link}
                  current={isCurrent(link.href, pathname)}
                  onNavigate={onNavigate}
                  className="site-mega-link"
                  showNote
                />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

/** A link inside a menu: internal pages use client navigation. */
function MenuLink({
  link,
  current,
  onNavigate,
  className,
  showNote = false,
}: {
  link: NavLink;
  current: boolean;
  onNavigate: () => void;
  className: string;
  showNote?: boolean;
}) {
  const body = (
    <>
      <span className="site-link-label">
        {link.label}
        {link.offsite && (
          <>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="sr-only"> (another website)</span>
          </>
        )}
      </span>
      {showNote && link.note && <span className="site-link-note">{link.note}</span>}
    </>
  );
  if (link.href.startsWith("/")) {
    return (
      <Link
        href={link.href}
        onClick={onNavigate}
        aria-current={current ? "page" : undefined}
        className={className}
      >
        {body}
      </Link>
    );
  }
  return (
    <a href={link.href} onClick={onNavigate} className={className}>
      {body}
    </a>
  );
}
