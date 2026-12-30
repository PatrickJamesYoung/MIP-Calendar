/**
 * Server-side verification of Cloudflare Turnstile tokens.
 *
 * Public site key: NEXT_PUBLIC_TURNSTILE_SITE_KEY (used by the widget)
 * Secret key:      TURNSTILE_SECRET_KEY
 *
 * If TURNSTILE_SECRET_KEY is unset, verification always passes with a
 * warning log — same rationale as email: don't block the submission flow
 * in dev/preview environments that don't have Turnstile wired up.
 *
 * The `error` text is shown to visitors as written, so it stays plain. The
 * codes Cloudflare returns go to the log.
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstile(
  token: string | null,
  remoteIp?: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    console.warn("[turnstile] TURNSTILE_SECRET_KEY not set — skipping verification");
    return { ok: true };
  }
  if (!token) {
    return {
      ok: false,
      error: "The spam check did not finish. Wait for the check mark, then try again.",
    };
  }

  const body = new URLSearchParams();
  body.set("secret", secret);
  body.set("response", token);
  if (remoteIp) body.set("remoteip", remoteIp);

  try {
    const res = await fetch(VERIFY_URL, {
      method: "POST",
      body,
    });
    const data = (await res.json()) as {
      success: boolean;
      "error-codes"?: string[];
    };
    if (!data.success) {
      console.warn(
        "[turnstile] verification failed:",
        (data["error-codes"] ?? []).join(", ") || "unknown"
      );
      return { ok: false, error: "The spam check did not pass. Try again." };
    }
    return { ok: true };
  } catch (e) {
    console.error("[turnstile] verify request failed:", (e as Error).message);
    return {
      ok: false,
      error: "The spam check could not be reached. Try again in a moment.",
    };
  }
}
