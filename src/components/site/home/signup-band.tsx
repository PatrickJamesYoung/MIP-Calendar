import { ExternalLink } from "lucide-react";
import type { MailchimpForm } from "@/lib/site/home";

/**
 * "Stay in Touch": signs a visitor up to the Movement Infrastructure Project
 * audience in Mailchimp.
 *
 * The form posts straight to Mailchimp's own signup address, so this app
 * never handles or stores the contact details, and it works without
 * JavaScript. Mailchimp shows its confirmation page in a new tab.
 */
export function SignupBand({ form }: { form: MailchimpForm | null }) {
  return (
    <section className="home-signup" aria-labelledby="signup-heading">
      <div className="site-wrap home-signup-in">
        <h2 id="signup-heading">Stay in Touch</h2>
        {form ? (
          <form action={form.action} method="post" target="_blank" rel="noopener">
            <label>
              <span>First Name</span>
              <input type="text" name="FNAME" autoComplete="given-name" />
            </label>
            <label>
              <span>Last Name</span>
              <input type="text" name="LNAME" autoComplete="family-name" />
            </label>
            <label>
              <span>Email (Required)</span>
              <input type="email" name="EMAIL" required autoComplete="email" spellCheck={false} />
            </label>
            <div className="home-signup-trap" aria-hidden="true">
              <input type="text" name={form.honeypot} tabIndex={-1} defaultValue="" />
            </div>
            <button type="submit" className="site-btn site-btn-dark">
              Sign Up
              <ExternalLink size={16} strokeWidth={2.25} aria-hidden="true" />
              <span className="sr-only"> for MIP emails (opens Mailchimp in a new tab)</span>
            </button>
          </form>
        ) : (
          <p data-signup-pending>
            The signup form will appear here once the Mailchimp form address is set. This note
            is only shown on previews.
          </p>
        )}
      </div>
    </section>
  );
}
