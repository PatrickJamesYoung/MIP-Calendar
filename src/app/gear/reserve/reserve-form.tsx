"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import Script from "next/script";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { submitReservationAction } from "./actions";
import { ReservationPolicyConsent } from "@/components/reservation-policy-consent";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { SEND_FAILED, checkGearDates, earliestStart } from "@/lib/reservation-dates";

interface Line {
  slug: string;
  name: string;
  unit: "per_event" | "per_day";
  quantity: number;
  unitContribution: number;
  lineFull: number;
  category: string | null;
  requiresElectricity: boolean;
  followUpAnswer: string | null;
}

// True when the request includes at least one item that needs power
// and doesn't include a battery/generator to run it on.
function needsBatteryGeneratorWarning(lines: Line[]): boolean {
  const anyRequires = lines.some((l) => l.requiresElectricity);
  if (!anyRequires) return false;
  const hasGenerator = lines.some((l) => {
    const name = l.name.toLowerCase();
    const slug = l.slug.toLowerCase();
    return (
      slug.includes("generator") ||
      name.includes("battery generator") ||
      name.includes("generator")
    );
  });
  return !hasGenerator;
}

interface Props {
  orgName: string;
  lines: Line[];
  subtotal: number;
  minNoticeHours: number;
  tentativeDisclaimer?: string;
  tierLabels: { full: string; mid: string; low: string };
  initialTier: "full" | "mid" | "low";
  turnstileSiteKey: string | null;
}

// Returns "YYYY-MM-DDTHH:MM" for the next full hour in America/New_York,
// then offset by N hours. Used for the pickup/return defaults.
function nextHourNyDatetimeLocal(offsetHours = 24): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  let y = parseInt(get("year"));
  let mo = parseInt(get("month"));
  let d = parseInt(get("day"));
  let h = parseInt(get("hour")) === 24 ? 0 : parseInt(get("hour"));
  // Round up to next hour, then add offset
  h = h + 1 + offsetHours;
  // Normalize using a Date in local — good enough for defaults
  const dt = new Date(Date.UTC(y, mo - 1, d, h, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  const hh = String(dt.getUTCHours()).padStart(2, "0");
  return `${yy}-${mm}-${dd}T${hh}:00`;
}

type State =
  | { kind: "idle" }
  | { kind: "error"; message: string; field?: string }
  | { kind: "success"; humanId: string };

export function ReserveForm(props: Props) {
  const {
    orgName,
    lines,
    subtotal,
    minNoticeHours,
    tentativeDisclaimer,
    tierLabels,
    initialTier,
    turnstileSiteKey,
  } = props;

  const [state, setState] = useState<State>({ kind: "idle" });
  const [isPending, startTransition] = useTransition();
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [pickupDefault, setPickupDefault] = useState<string>("");
  const [returnDefault, setReturnDefault] = useState<string>("");
  // Earliest pickup the notice rule allows. Set in the browser only, so the
  // server's clock never disagrees with the visitor's page.
  const [pickupMin, setPickupMin] = useState<string | undefined>(undefined);
  const [tier, setTier] = useState<"full" | "mid" | "low">(initialTier);

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  const problemField = state.kind === "error" ? state.field : undefined;
  const showElectricityWarning = needsBatteryGeneratorWarning(lines);
  const followUpLines = lines.filter(
    (l) => l.followUpAnswer && l.followUpAnswer.trim() !== ""
  );

  // Preserve the current cart when returning to /gear so items aren't lost.
  // Mirrors the URL shape GearBrowser reads (items=slug:qty,...;answers=slug|text;...).
  const editGearUrl = (() => {
    if (lines.length === 0) return "/gear";
    const itemsParam = lines
      .map((l) => `${l.slug}:${l.quantity}`)
      .join(",");
    const answersParam = lines
      .filter((l) => l.followUpAnswer && l.followUpAnswer.trim())
      .map((l) => `${l.slug}|${l.followUpAnswer!.trim().slice(0, 500)}`)
      .join(";");
    const params = new URLSearchParams({ items: itemsParam, tier });
    if (answersParam) params.set("answers", answersParam);
    return `/gear?${params.toString()}`;
  })();

  useEffect(() => {
    // Compute defaults on client to avoid SSR/CSR time drift
    const noticeOffset = Math.max(24, minNoticeHours);
    setPickupDefault(nextHourNyDatetimeLocal(noticeOffset));
    setReturnDefault(nextHourNyDatetimeLocal(noticeOffset + 24));
    setPickupMin(earliestStart(minNoticeHours));
  }, [minNoticeHours]);

  // Turnstile setup — explicit render so React re-renders can't clobber it.
  //
  // We deliberately do NOT rely on Turnstile's auto-render (`.cf-turnstile`
  // divs scanned on script load). Auto-render races against React's initial
  // effect pass: Turnstile calls `render()` and gets a widget id, but a
  // follow-up React reconcile can detach the container before the widget
  // iframe is mounted, leaving a stub div with no iframe inside.
  useEffect(() => {
    if (!turnstileSiteKey) return;
    const sitekey = turnstileSiteKey;

    let cancelled = false;

    function mountWidget() {
      if (cancelled) return;
      const w = window as unknown as {
        turnstile?: {
          render: (
            el: HTMLElement,
            opts: {
              sitekey: string;
              callback?: (token: string) => void;
              "expired-callback"?: () => void;
              "error-callback"?: () => void;
            }
          ) => string;
          remove: (id: string) => void;
          ready?: (cb: () => void) => void;
        };
      };
      const container = turnstileContainerRef.current;
      if (!w.turnstile || !container) {
        // Script hasn't loaded yet — poll briefly.
        setTimeout(mountWidget, 100);
        return;
      }
      // Guard against double-render from strict mode.
      if (turnstileWidgetIdRef.current) return;
      try {
        const id = w.turnstile.render(container, {
          sitekey,
          callback: (token: string) => setTurnstileToken(token),
          "expired-callback": () => setTurnstileToken(null),
          "error-callback": () => setTurnstileToken(null),
        });
        turnstileWidgetIdRef.current = id;
      } catch (e) {
        console.warn("[turnstile] render failed:", (e as Error).message);
      }
    }

    mountWidget();

    return () => {
      cancelled = true;
      const w = window as unknown as {
        turnstile?: { remove: (id: string) => void };
      };
      const id = turnstileWidgetIdRef.current;
      if (w.turnstile && id) {
        try {
          w.turnstile.remove(id);
        } catch {
          // ignore
        }
      }
      turnstileWidgetIdRef.current = null;
    };
  }, [turnstileSiteKey]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);

    // Catch a date mix-up here, before anything is sent.
    const dateProblem = checkGearDates(
      String(formData.get("pickup_at") ?? ""),
      String(formData.get("return_at") ?? ""),
      minNoticeHours
    );
    if (dateProblem) {
      setState({ kind: "error", ...dateProblem });
      form.querySelector<HTMLInputElement>(`[name="${dateProblem.field}"]`)?.focus();
      return;
    }

    setState({ kind: "idle" });
    if (turnstileToken) formData.set("cf-turnstile-response", turnstileToken);

    startTransition(async () => {
      try {
        const result = await submitReservationAction(formData);
        if (result.ok) {
          setState({ kind: "success", humanId: result.humanId });
          // Scroll to top so the confirmation is visible
          if (typeof window !== "undefined") {
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
        } else {
          setState({ kind: "error", message: result.error });
        }
      } catch (err) {
        // A dropped connection or a server fault. Keep the form and what
        // was typed rather than letting the error page replace it.
        console.error("[gear-reserve] send failed:", err);
        setState({ kind: "error", message: SEND_FAILED });
      }
    });
  }

  if (state.kind === "success") {
    const tentative =
      tentativeDisclaimer ??
      "Your reservation is tentative until an organizer confirms.";
    if (NEW_SITE_ENABLED) {
      return (
        <div className="site-callout mt-8">
          <h2>Request Submitted</h2>
          <p className="mt-2 text-sm">
            Your reservation ID is{" "}
            <code className="bg-white px-1.5 py-0.5 font-mono">
              {state.humanId}
            </code>
            . We just sent a confirmation to your email. An organizer will
            review the request within 3 business days.
          </p>
          <p className="mt-3 text-sm">{tentative}</p>
          <div className="mt-5 mb-3">
            <Link href="/gear" className="site-btn">
              Back to Gear Library
            </Link>
          </div>
        </div>
      );
    }
    return (
      <div className="mt-8 rounded-lg border border-emerald-200 bg-emerald-50 p-6">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-6 w-6 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-lg font-semibold text-emerald-900">
              Request submitted
            </h2>
            <p className="mt-1 text-sm text-emerald-900">
              Your reservation ID is{" "}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono">
                {state.humanId}
              </code>
              . We just sent a confirmation to your email. An organizer will
              review the request within 3 business days.
            </p>
            <p className="mt-3 text-sm text-emerald-900">{tentative}</p>
            <div className="mt-4">
              <Link
                href="/gear"
                className="inline-block rounded-md px-4 py-2 text-sm font-medium text-white"
                style={{ backgroundColor: "var(--color-mip-purple)" }}
              >
                Back to gear library
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {turnstileSiteKey && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          async
          defer
        />
      )}

      <form onSubmit={onSubmit} className="mt-8 space-y-8">
        {/* Line summary */}
        <section className="rounded-lg border border-mip-gray-200 bg-white shadow-sm overflow-hidden">
          <header className="px-4 py-3 border-b border-mip-gray-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-mip-gray-500">
              Requested items
            </h2>
            <Link
              href={editGearUrl}
              className="text-xs text-mip-gray-500 hover:text-mip-purple hover:underline"
            >
              Edit
            </Link>
          </header>
          <table className="w-full text-sm">
            <thead className="bg-mip-gray-50 text-xs uppercase tracking-wide text-mip-gray-500">
              <tr>
                <th className="text-left px-4 py-2 font-medium">Item</th>
                <th className="text-right px-4 py-2 font-medium">Qty</th>
                <th className="text-right px-4 py-2 font-medium">Unit</th>
                <th className="text-right px-4 py-2 font-medium">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.slug} className="border-t border-mip-gray-200">
                  <td className="px-4 py-2">
                    <div className="font-medium">{l.name}</div>
                    {l.category && (
                      <div className="text-xs text-mip-gray-500">
                        {l.category}
                      </div>
                    )}
                    {l.followUpAnswer && (
                      <div className="mt-1 text-xs text-mip-gray-600">
                        <span className="text-mip-gray-500">Note: </span>
                        {l.followUpAnswer}
                      </div>
                    )}
                  </td>
                  <td className="text-right px-4 py-2 tabular-nums">
                    {l.quantity}
                  </td>
                  <td className="text-right px-4 py-2 tabular-nums text-mip-gray-700">
                    ${l.unitContribution.toFixed(2)}
                    <span className="text-xs text-mip-gray-500">
                      /{l.unit === "per_day" ? "day" : "event"}
                    </span>
                  </td>
                  <td className="text-right px-4 py-2 tabular-nums font-medium">
                    ${l.lineFull.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-mip-gray-50">
              <tr className="border-t border-mip-gray-200">
                <td colSpan={3} className="text-right px-4 py-2 text-mip-gray-700">
                  Subtotal (suggested)
                </td>
                <td className="text-right px-4 py-2 tabular-nums font-semibold">
                  ${subtotal.toFixed(2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>

        {/* Hidden inputs so the server action receives follow-up answers */}
        {followUpLines.map((l) => (
          <input
            key={l.slug}
            type="hidden"
            name={`follow_up_answer__${l.slug}`}
            value={l.followUpAnswer ?? ""}
          />
        ))}

        {showElectricityWarning && (
          <div
            role="alert"
            className="rounded-lg border border-amber-300 bg-amber-50 p-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-sm text-amber-900">
                <p className="font-semibold">Heads up — you may need power</p>
                <p className="mt-1 leading-relaxed">
                  Your request includes gear that requires electricity to
                  operate but you didn’t request a battery generator. If
                  you’re planning on using this gear in a location without
                  access to power, consider{" "}
                  <Link
                    href={editGearUrl}
                    className="underline hover:text-amber-950"
                  >
                    adding a battery generator
                  </Link>{" "}
                  to your request.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Requester */}
        <Section title="About you">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Your name *"
              name="requester_name"
              autoComplete="name"
              required
              maxLength={120}
            />
            <TextField
              label="Email *"
              name="requester_email"
              type="email"
              autoComplete="email"
              required
              maxLength={255}
            />
            <TextField
              label="Phone (optional)"
              name="requester_phone"
              type="tel"
              autoComplete="tel"
              maxLength={40}
            />
            <TextField
              label="Organization (optional)"
              name="organization"
              autoComplete="organization"
              maxLength={200}
              placeholder="e.g. Popular Democracy, DC Justice Lab…"
            />
          </div>

          <fieldset className="mt-4">
            <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-mip-gray-500">
              How would you describe your organization? *
            </legend>
            <div className="space-y-2">
              {(["full", "mid", "low"] as const).map((k) => (
                <label
                  key={k}
                  className={`flex items-start gap-2 rounded-md border px-3 py-2 cursor-pointer text-sm ${
                    tier === k
                      ? "border-mip-purple bg-mip-purple/5"
                      : "border-mip-gray-300 bg-white hover:bg-mip-gray-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="org_tier"
                    value={k}
                    checked={tier === k}
                    onChange={() => setTier(k)}
                    className="mt-1"
                  />
                  <span>{tierLabels[k]}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-mip-gray-500">
              This adjusts the suggested contribution. It's honor-system —
              you can always pay less (or nothing).
            </p>
          </fieldset>
        </Section>

        {/* Event */}
        <Section title="About your event">
          <TextArea
            label="What's the event? *"
            name="event_description"
            required
            rows={3}
            maxLength={2000}
            placeholder="A quick description helps us prioritize and confirm availability."
          />

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <TextField
              label="Pickup date & time *"
              name="pickup_at"
              type="datetime-local"
              required
              min={pickupMin}
              aria-invalid={problemField === "pickup_at" || undefined}
              aria-describedby={problemField === "pickup_at" ? "gear-date-problem" : undefined}
              defaultValue={pickupDefault}
            />
            <TextField
              label="Return date & time *"
              name="return_at"
              type="datetime-local"
              required
              min={pickupMin}
              aria-invalid={problemField === "return_at" || undefined}
              aria-describedby={problemField === "return_at" ? "gear-date-problem" : undefined}
              defaultValue={returnDefault}
            />
          </div>
          {/* The same message as above the button, repeated where the
              keyboard has just been put so it is in view. */}
          {state.kind === "error" && problemField && (
            <p id="gear-date-problem" className="mt-1 text-xs text-red-700">
              {state.message}
            </p>
          )}
          <p className="mt-1 text-xs text-mip-gray-500">
            Times are Eastern (America/New_York). We need at least{" "}
            <strong>{minNoticeHours} hours</strong> of notice.
          </p>

          <p className="mt-3 text-xs text-mip-gray-500">
            The name and phone you gave above are what we'll use to reach
            you on-site — no separate contact needed. Pickup details will be
            included in your confirmation email.
          </p>
        </Section>

        {/* Confirm */}
        <Section title="One last thing">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="acknowledged_tentative"
              value="true"
              required
              className="mt-1"
            />
            <span>
              I understand this request is <strong>tentative</strong> until an
              organizer confirms. *
            </span>
          </label>
          {tentativeDisclaimer && (
            <p className="mt-2 text-xs text-mip-gray-500 leading-relaxed">
              {tentativeDisclaimer}
            </p>
          )}
          <ReservationPolicyConsent />

          {turnstileSiteKey && (
            <div className="mt-4">
              <div ref={turnstileContainerRef} />
            </div>
          )}
        </Section>

        {/* Hidden cart payload */}
        <input
          type="hidden"
          name="cart"
          value={lines.map((l) => `${l.slug}:${l.quantity}`).join(",")}
        />

        {/* Always on the page, so a screen reader announces a message the
            moment one appears. */}
        <div role="alert">
          {state.kind === "error" && (
            <div className="rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 flex items-start gap-2">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div>{state.message}</div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-mip-gray-500 max-w-md">
            {orgName} uses your information to coordinate this request and
            related billing, with service providers as described in the Privacy Policy.
          </p>
          <button
            type="submit"
            disabled={isPending}
            className={
              NEW_SITE_ENABLED
                ? "site-btn disabled:opacity-60"
                : "rounded-md px-5 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60"
            }
            style={
              NEW_SITE_ENABLED
                ? undefined
                : { backgroundColor: "var(--color-mip-purple)" }
            }
          >
            {isPending ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Submitting…
              </span>
            ) : NEW_SITE_ENABLED ? (
              "Submit Reservation Request"
            ) : (
              "Submit reservation request"
            )}
          </button>
        </div>
      </form>
    </>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-mip-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-mip-gray-500 mb-4">
        {title}
      </h2>
      {children}
    </section>
  );
}

function TextField({
  label,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block text-sm">
      <div className="mb-1 text-xs font-medium uppercase tracking-wide text-mip-gray-500">
        {label}
      </div>
      <input
        {...rest}
        className="w-full rounded-md border border-mip-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-mip-purple/40"
      />
    </label>
  );
}

function TextArea({
  label,
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className="block text-sm">
      <div className="mb-1 text-xs font-medium uppercase tracking-wide text-mip-gray-500">
        {label}
      </div>
      <textarea
        {...rest}
        className="w-full rounded-md border border-mip-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-mip-purple/40"
      />
    </label>
  );
}
