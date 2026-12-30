/**
 * Givebutter settings for the Donate page. Both values are public: they
 * appear in the page source of any site that embeds a Givebutter form.
 *
 * Until both are set and look right, the page asks people to email about giving instead.
 */
export const GIVEBUTTER_ACCOUNT = (process.env.NEXT_PUBLIC_GIVEBUTTER_ACCOUNT ?? "").trim();
export const GIVEBUTTER_CAMPAIGN = (process.env.NEXT_PUBLIC_GIVEBUTTER_CAMPAIGN ?? "").trim();
/** Givebutter's script rejects account IDs that are not 16 letters and digits. */
export const GIVING_READY =
  /^[a-z0-9]{16}$/i.test(GIVEBUTTER_ACCOUNT) && /^[a-z0-9-]+$/i.test(GIVEBUTTER_CAMPAIGN);
