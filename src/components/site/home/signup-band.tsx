import type { MailchimpForm } from "@/lib/site/home";

/**
 * "Stay in Touch": signs a visitor up to the Movement Infrastructure Project
 * audience in Mailchimp.
 *
 * The form posts straight to Mailchimp's own signup address, so this app
 * never handles or stores the email address, and it works without
 * JavaScript. Mailchimp shows its confirmation page in a new tab.
 */
export function SignupBand({ form }: { form: MailchimpForm | null }) {
  return (
    <section className="home-signup" aria-labelledby="signup-heading">
      <div className="site-wrap">
        <div className="home-signup-in">
          <h2 className="site-hl" id="signup-heading">
            Stay in Touch
          </h2>
          <p>Occasional email about new gear, events at the space and ways to get involved.</p>
          {form ? (
            <form action={form.action} method="post" target="_blank" rel="noopener">
              <label htmlFor="signup-email">Email address</label>
              <div className="home-signup-row">
                <input
                  id="signup-email"
                  type="email"
                  name="EMAIL"
                  required
                  autoComplete="email"
                  spellCheck={false}
                />
                <div className="home-signup-trap" aria-hidden="true">
                  <input type="text" name={form.honeypot} tabIndex={-1} defaultValue="" />
                </div>
                <button type="submit" className="site-btn site-btn-dark">
                  Sign Up
                </button>
              </div>
              <p className="home-signup-note">Mailchimp opens in a new tab to confirm.</p>
            </form>
          ) : (
            <p className="home-signup-note" data-signup-pending>
              The signup form will appear here once the Mailchimp form address is set. This note
              is only shown on previews.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
