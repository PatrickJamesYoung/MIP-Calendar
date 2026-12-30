"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Minus, Package, Plus, ShoppingCart, Search, X } from "lucide-react";
import { SmartImg } from "@/components/ui/smart-img";
import { useModalFocus } from "@/components/ui/use-modal-focus";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";

interface Item {
  id: string;
  slug: string;
  name: string;
  category: string | null;
  quantity_total: number;
  suggested_contribution: number;
  unit: "per_event" | "per_day";
  short_description: string | null;
  how_to_use_url: string | null;
  photo_url: string | null;
  follow_up_question: string | null;
  sort_order: number;
}

interface CartLine {
  qty: number;
  followUpAnswer?: string;
}

type Tier = "full" | "mid" | "low";

interface Props {
  items: Item[];
  tierLabels: Record<Tier, string>;
  tierMultipliers: Record<Tier, number>;
}

/** Price label. On the new site a zero amount reads "Free". */
function priceLabel(amount: number): string {
  if (NEW_SITE_ENABLED && amount === 0) return "Free";
  return `$${amount.toFixed(2)}`;
}

const ALL_CATEGORIES = "__all__";
const UNCATEGORIZED = "Other";

// Canonical category order on the storefront. Categories not listed here
// fall to the end of the list in alpha order (with `UNCATEGORIZED` last).
// Match strings must equal the `category` values in gear_items exactly.
const CATEGORY_ORDER: readonly string[] = [
  "Sound Equipment",
  "Stage and Production",
  "Event and Logistics",
];

function compareCategories(a: string, b: string): number {
  const ai = CATEGORY_ORDER.indexOf(a);
  const bi = CATEGORY_ORDER.indexOf(b);
  // Uncategorized items always sort last.
  if (a === UNCATEGORIZED && b !== UNCATEGORIZED) return 1;
  if (b === UNCATEGORIZED && a !== UNCATEGORIZED) return -1;
  // Both in the ordered list: use the list index.
  if (ai !== -1 && bi !== -1) return ai - bi;
  // One in the list, the other isn't: the listed one wins.
  if (ai !== -1) return -1;
  if (bi !== -1) return 1;
  // Neither listed: fall back to alpha.
  return a.localeCompare(b);
}

export function GearBrowser({ items, tierLabels, tierMultipliers }: Props) {
  const searchParams = useSearchParams();

  // Hydrate cart + tier from URL so returning from /gear/reserve preserves
  // what the user had picked. Reserve page's "Edit" link points back here
  // with the same query string it used to reach the reservation.
  const [cart, setCart] = useState<Record<string, CartLine>>(() =>
    hydrateCartFromParams(searchParams, items)
  );
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>(ALL_CATEGORIES);
  const [tier, setTier] = useState<Tier>(() => {
    const t = searchParams?.get("tier");
    if (t === "full" || t === "mid" || t === "low") return t;
    return "full";
  });
  const [openItem, setOpenItem] = useState<Item | null>(null);

  const multiplier = tierMultipliers[tier] ?? 1;

  const categories = useMemo(() => {
    const seen = new Set<string>();
    for (const it of items) seen.add(it.category ?? UNCATEGORIZED);
    return Array.from(seen).sort(compareCategories);
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      const cat = it.category ?? UNCATEGORIZED;
      if (category !== ALL_CATEGORIES && cat !== category) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        (it.short_description ?? "").toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q)
      );
    });
  }, [items, query, category]);

  // Group filtered items by category, preserving alpha order per group.
  const grouped = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const it of filtered) {
      const key = it.category ?? UNCATEGORIZED;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(it);
    }
    return Array.from(map.entries()).sort(([a], [b]) => compareCategories(a, b));
  }, [filtered]);

  const cartCount = Object.values(cart).reduce(
    (a, line) => a + (line?.qty ?? 0),
    0
  );

  const cartSubtotal = useMemo(() => {
    let sum = 0;
    for (const it of items) {
      const q = cart[it.slug]?.qty ?? 0;
      if (q > 0)
        sum += q * Number(it.suggested_contribution ?? 0) * multiplier;
    }
    return sum;
  }, [cart, items, multiplier]);

  const reserveUrl = useMemo(() => {
    const entries = Object.entries(cart).filter(
      ([, line]) => (line?.qty ?? 0) > 0
    );
    if (entries.length === 0) return null;
    const items = entries.map(([slug, line]) => `${slug}:${line.qty}`).join(",");
    const answers = entries
      .filter(([, line]) => line.followUpAnswer && line.followUpAnswer.trim())
      .map(
        ([slug, line]) =>
          `${slug}|${line.followUpAnswer!.trim().slice(0, 500)}`
      )
      .join(";");
    const params = new URLSearchParams({ items, tier });
    if (answers) params.set("answers", answers);
    return `/gear/reserve?${params.toString()}`;
  }, [cart, tier]);

  function setLine(
    slug: string,
    qty: number,
    max: number,
    followUpAnswer?: string
  ) {
    setCart((c) => {
      const copy = { ...c };
      const clamped = Math.max(0, Math.min(qty, max));
      if (clamped === 0) {
        delete copy[slug];
      } else {
        const trimmed = followUpAnswer?.trim();
        copy[slug] = {
          qty: clamped,
          ...(trimmed ? { followUpAnswer: trimmed } : {}),
        };
      }
      return copy;
    });
  }

  return (
    <div>
      {/* Filter + tier bar */}
      <div className="mb-6 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              aria-hidden
              className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-mip-gray-400"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search items…"
              aria-label="Search gear"
              className="w-full rounded-md border border-mip-gray-300 bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-mip-purple/40"
            />
          </div>
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-md border border-mip-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-mip-purple/40"
          >
            <option value={ALL_CATEGORIES}>All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {/* Read out by screen readers when a search or filter changes it. */}
          <div
            role="status"
            aria-atomic="true"
            className="ml-auto text-xs text-mip-gray-500 tabular-nums"
          >
            {filtered.length} of {items.length} items
          </div>
        </div>

        <TierPicker tier={tier} onChange={setTier} labels={tierLabels} />
      </div>

      {/* Empty states */}
      {items.length === 0 && (
        <div className="rounded-lg border border-mip-gray-200 bg-white p-8 text-center text-mip-gray-500">
          No gear is currently available. Check back soon.
        </div>
      )}

      {items.length > 0 && filtered.length === 0 && (
        <div className="rounded-lg border border-mip-gray-200 bg-white p-8 text-center text-mip-gray-500">
          Nothing matches that filter.
        </div>
      )}

      {/* Grouped grid */}
      <div className="space-y-10">
        {grouped.map(([cat, catItems]) => (
          <section key={cat}>
            <h2
              className="mb-4 text-xl font-bold text-mip-gray-900 border-b border-mip-gray-200 pb-2"
            >
              {cat}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {catItems.map((it) => {
                const qtyInCart = cart[it.slug]?.qty ?? 0;
                const adjustedPrice =
                  Number(it.suggested_contribution ?? 0) * multiplier;
                return (
                  <article
                    key={it.id}
                    onClick={() => setOpenItem(it)}
                    className={`cursor-pointer rounded-lg border bg-white shadow-sm overflow-hidden flex flex-col text-left transition hover:shadow-md focus-within:ring-2 focus-within:ring-mip-purple/40 ${
                      qtyInCart > 0
                        ? "border-mip-purple"
                        : "border-mip-gray-200"
                    }`}
                  >
                    {it.photo_url && (
                      <SmartImg
                        src={it.photo_url}
                        alt={it.name}
                        sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw"
                        className="w-full aspect-[4/3] object-cover bg-mip-gray-100"
                      />
                    )}
                    {NEW_SITE_ENABLED && !it.photo_url && (
                      <div className="gear-ph" aria-hidden>
                        <Package strokeWidth={1.5} />
                      </div>
                    )}

                    <div className="p-4 flex-1 flex flex-col">
                      <h3 className="font-semibold text-mip-gray-900 leading-snug">
                        {/* The whole card opens the details on click. This
                            button gives keyboard and screen reader visitors
                            the same way in; its click reaches the card's
                            handler, so it needs none of its own. */}
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          className="cursor-pointer text-left active:scale-none active:filter-none"
                        >
                          {it.name}
                        </button>
                      </h3>

                      {it.short_description && (
                        <p className="gear-card-desc mt-1 text-xs text-mip-gray-600 leading-relaxed line-clamp-2">
                          {it.short_description}
                        </p>
                      )}

                      <div className="mt-auto pt-3 flex items-baseline justify-between">
                        <div className="text-sm">
                          <span className="font-medium tabular-nums text-mip-gray-900">
                            {priceLabel(adjustedPrice)}
                          </span>
                          {!(NEW_SITE_ENABLED && adjustedPrice === 0) && (
                            <span className="gear-card-meta text-xs text-mip-gray-500">
                              {" "}
                              / {it.unit === "per_day" ? "day" : "event"}
                            </span>
                          )}
                        </div>
                        {qtyInCart > 0 ? (
                          <span
                            className="gear-card-meta rounded-full bg-mip-purple/10 px-2 py-0.5 text-[11px] font-semibold text-mip-purple"
                          >
                            {qtyInCart} in list
                          </span>
                        ) : (
                          <span className="gear-card-meta text-[11px] text-mip-gray-500">
                            {NEW_SITE_ENABLED ? "Details" : "Tap for details"}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Sticky cart bar */}
      {cartCount > 0 && (
        <div className="sticky bottom-4 z-20 mt-8 flex justify-center">
          <div
            className="flex items-center gap-4 rounded-full px-5 py-3 shadow-lg"
            style={{
              backgroundColor: "var(--color-mip-purple)",
              color: "white",
            }}
          >
            <ShoppingCart className="h-5 w-5" aria-hidden />
            <div className="text-sm">
              <span className="font-semibold tabular-nums">{cartCount}</span>{" "}
              item{cartCount === 1 ? "" : "s"}
              <span className="opacity-60 mx-2">·</span>
              <span className="tabular-nums">
                ${cartSubtotal.toFixed(2)}
              </span>{" "}
              <span className="opacity-60">suggested</span>
            </div>
            {reserveUrl && (
              <Link
                href={reserveUrl}
                className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold"
                style={{ color: "var(--color-mip-purple)" }}
              >
                {NEW_SITE_ENABLED ? "Review Request →" : "Review request →"}
              </Link>
            )}
          </div>
        </div>
      )}

      {openItem && (
        <ItemModal
          item={openItem}
          multiplier={multiplier}
          initialQty={cart[openItem.slug]?.qty ?? 0}
          initialAnswer={cart[openItem.slug]?.followUpAnswer ?? ""}
          onClose={() => setOpenItem(null)}
          onSave={(qty, answer) => {
            setLine(openItem.slug, qty, openItem.quantity_total, answer);
            setOpenItem(null);
          }}
        />
      )}
    </div>
  );
}

// ────────────────── Tier picker ──────────────────

function TierPicker({
  tier,
  onChange,
  labels,
}: {
  tier: Tier;
  onChange: (t: Tier) => void;
  labels: Record<Tier, string>;
}) {
  return (
    <fieldset className="rounded-lg border border-mip-gray-200 bg-white p-4">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-mip-gray-600">
        Sliding scale
      </legend>
      <p className="mb-3 text-xs text-mip-gray-500">
        Pick the tier that describes you. Prices below adjust — you can
        always pay less.
      </p>
      <div className="grid gap-2 md:grid-cols-3">
        {(["full", "mid", "low"] as const).map((k) => (
          <label
            key={k}
            className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm ${
              tier === k
                ? "border-mip-purple bg-mip-purple/5"
                : "border-mip-gray-300 bg-white hover:bg-mip-gray-50"
            }`}
          >
            <input
              type="radio"
              name="tier"
              value={k}
              checked={tier === k}
              onChange={() => onChange(k)}
              className="mt-1"
            />
            <span className="leading-snug">{labels[k]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ────────────────── Item modal (quantity picker) ──────────────────

function ItemModal({
  item,
  multiplier,
  initialQty,
  initialAnswer,
  onClose,
  onSave,
}: {
  item: Item;
  multiplier: number;
  initialQty: number;
  initialAnswer: string;
  onClose: () => void;
  onSave: (qty: number, answer?: string) => void;
}) {
  const [qty, setQty] = useState<number>(initialQty > 0 ? initialQty : 1);
  const [answer, setAnswer] = useState<string>(initialAnswer);
  const max = item.quantity_total;
  const adjustedUnit = Number(item.suggested_contribution ?? 0) * multiplier;
  const requiresAnswer = Boolean(item.follow_up_question?.trim());
  const answerMissing = requiresAnswer && answer.trim() === "";
  const titleId = useId();
  const panelRef = useModalFocus<HTMLDivElement>(true, onClose);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-xl overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <header className="flex items-center justify-between border-b border-mip-gray-200 px-5 py-3">
          <div>
            <h3
              id={titleId}
              className="text-base font-semibold text-mip-gray-900"
            >
              {item.name}
            </h3>
            {item.category && (
              <p className="text-[11px] uppercase tracking-wide text-mip-gray-500">
                {item.category}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-mip-gray-400 hover:bg-mip-gray-100 hover:text-mip-gray-700"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="max-h-[70vh] overflow-y-auto">
          {item.photo_url && (
            <SmartImg
              src={item.photo_url}
              alt={item.name}
              sizes="(min-width: 640px) 640px, 100vw"
              className="w-full aspect-[4/3] object-cover bg-mip-gray-100"
            />
          )}

          <div className="p-5 space-y-4">
            {item.short_description && (
              <p className="text-sm text-mip-gray-700 leading-relaxed whitespace-pre-line">
                {item.short_description}
              </p>
            )}

            <div className="flex items-baseline justify-between text-sm">
              <div>
                <span className="font-semibold tabular-nums text-mip-gray-900">
                  {priceLabel(adjustedUnit)}
                </span>
                {!(NEW_SITE_ENABLED && adjustedUnit === 0) && (
                  <span className="text-xs text-mip-gray-500">
                    {" "}
                    / {item.unit === "per_day" ? "day" : "event"}
                  </span>
                )}
                {multiplier !== 1 && (
                  <span className="ml-2 text-xs text-mip-gray-400">
                    (adjusted for your tier)
                  </span>
                )}
              </div>
              <div className="text-xs text-mip-gray-500">
                {max} available
              </div>
            </div>

            {item.how_to_use_url && (
              <a
                href={item.how_to_use_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-xs text-mip-purple hover:underline"
              >
                How to use ↗
              </a>
            )}

            {requiresAnswer && (
              <div>
                <label
                  htmlFor="gear-follow-up-answer"
                  className="mb-1 block text-xs font-medium uppercase tracking-wide text-mip-gray-500"
                >
                  {item.follow_up_question}{" "}
                  <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="gear-follow-up-answer"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value.slice(0, 500))}
                  rows={2}
                  maxLength={500}
                  required
                  aria-invalid={answerMissing}
                  className={`w-full rounded-md border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-mip-purple/40 ${
                    answerMissing
                      ? "border-rose-400"
                      : "border-mip-gray-300"
                  }`}
                  placeholder="Your answer…"
                />
                <p className="mt-1 text-xs text-mip-gray-500">
                  Required to add this item.
                </p>
              </div>
            )}

            <div>
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-mip-gray-500">
                Quantity
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="h-9 w-9 flex items-center justify-center rounded-md border border-mip-gray-300 hover:bg-mip-gray-50"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  type="number"
                  aria-label="Quantity"
                  min={1}
                  max={max}
                  value={qty}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (Number.isFinite(n))
                      setQty(Math.max(1, Math.min(max, n)));
                  }}
                  className="w-16 rounded-md border border-mip-gray-300 px-2 py-1.5 text-center text-sm tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(max, q + 1))}
                  aria-label="Increase quantity"
                  disabled={qty >= max}
                  className="h-9 w-9 flex items-center justify-center rounded-md border border-mip-gray-300 hover:bg-mip-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <span className="ml-2 text-sm text-mip-gray-600 tabular-nums">
                  Line total{" "}
                  <span className="font-medium text-mip-gray-900">
                    ${(qty * adjustedUnit).toFixed(2)}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-mip-gray-200 bg-mip-gray-50 px-5 py-3">
          {initialQty > 0 && (
            <button
              type="button"
              onClick={() => onSave(0)}
              className="rounded-md border border-mip-gray-300 bg-white px-4 py-2 text-sm font-medium text-mip-gray-700 hover:bg-mip-gray-50"
            >
              {NEW_SITE_ENABLED ? "Remove from List" : "Remove from list"}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-mip-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-mip-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(qty, requiresAnswer ? answer : undefined)}
            disabled={answerMissing}
            className="rounded-md px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            style={{ backgroundColor: "var(--color-mip-purple)" }}
          >
            {initialQty > 0 ? "Update" : NEW_SITE_ENABLED ? "Add to List" : "Add to list"}
          </button>
        </footer>
      </div>
    </div>
  );
}

// URL hydration helpers ---------------------------------------------------
//
// Matches the reserve page's parser: cart is ?items=slug:qty,slug:qty
// and answers are ?answers=slug|text;slug|text
function hydrateCartFromParams(
  params: URLSearchParams | null,
  items: Item[]
): Record<string, CartLine> {
  if (!params) return {};
  const rawItems = params.get("items");
  if (!rawItems) return {};

  const bySlug = new Map(items.map((it) => [it.slug, it]));
  const rawAnswers = params.get("answers") ?? "";
  const answerMap = new Map<string, string>();
  for (const chunk of rawAnswers.split(";")) {
    const idx = chunk.indexOf("|");
    if (idx <= 0) continue;
    const slug = chunk.slice(0, idx).trim();
    const answer = chunk.slice(idx + 1).trim();
    if (slug && answer) answerMap.set(slug, answer.slice(0, 500));
  }

  const cart: Record<string, CartLine> = {};
  for (const chunk of rawItems.split(",")) {
    const [slug, qtyRaw] = chunk.split(":");
    if (!slug) continue;
    const item = bySlug.get(slug.trim());
    if (!item) continue;
    const qty = Number.parseInt(qtyRaw ?? "0", 10);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const clamped = Math.min(qty, item.quantity_total);
    if (clamped <= 0) continue;
    const answer = answerMap.get(slug.trim());
    cart[item.slug] = {
      qty: clamped,
      ...(answer ? { followUpAnswer: answer } : {}),
    };
  }
  return cart;
}
