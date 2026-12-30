"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { sendContactMessage } from "@/app/contact/actions";
import { CONTACT_FIELDS, CONTACT_LIMITS, type ContactField } from "@/lib/contact/fields";
import { TurnstileCheck } from "./turnstile-check";
import styles from "./forms.module.css";

type Problem = { error: string; fields: Partial<Record<ContactField, string>> };

export function ContactForm({ turnstileSiteKey }: { turnstileSiteKey: string | null }) {
  const [isPending, startTransition] = useTransition();
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [token, setToken] = useState("");
  // Counts attempts; a new number gives the spam check a new token.
  const [attempt, setAttempt] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const thanks = useRef<HTMLDivElement>(null);

  // Take keyboard and screen reader users to what changed.
  useEffect(() => {
    if (sent) thanks.current?.focus();
  }, [sent]);
  useEffect(() => {
    if (!problem) return;
    const first = CONTACT_FIELDS.find((name) => problem.fields[name]);
    const target = first
      ? form.current?.querySelector<HTMLElement>(`[name="${first}"]`)
      : alert.current;
    target?.focus();
  }, [problem]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;
    const data = new FormData(event.currentTarget);
    data.set("turnstile_token", token);
    startTransition(async () => {
      try {
        const result = await sendContactMessage(data);
        if (result.ok) {
          setSent(true);
          return;
        }
        setProblem({ error: result.error, fields: result.fields ?? {} });
      } catch {
        setProblem({
          error: "Your message could not be sent. Check your connection and try again.",
          fields: {},
        });
      }
      setToken("");
      setAttempt((n) => n + 1);
    });
  }

  if (sent) {
    return (
      <div ref={thanks} tabIndex={-1} className={styles.sent}>
        <h2 className="site-hl">Message Sent</h2>
        <p>Thanks for writing. We will reply to the email address you gave us.</p>
      </div>
    );
  }

  const field = (name: ContactField) => ({
    id: `contact-${name}`,
    name,
    required: true,
    maxLength: CONTACT_LIMITS[name],
    "aria-invalid": problem?.fields[name] ? true : undefined,
    "aria-describedby": problem?.fields[name] ? `contact-${name}-problem` : undefined,
  });
  const note = (name: ContactField) =>
    problem?.fields[name] && (
      <p id={`contact-${name}-problem`} className={styles.problem}>
        {problem.fields[name]}
      </p>
    );

  return (
    <form ref={form} onSubmit={submit} className={styles.form}>
      {problem && (
        <div ref={alert} role="alert" tabIndex={-1} className={styles.alert}>
          {problem.error}
        </div>
      )}
      <div className={styles.field}>
        <label htmlFor="contact-name">Your name</label>
        <input {...field("name")} type="text" autoComplete="name" />
        {note("name")}
      </div>
      <div className={styles.field}>
        <label htmlFor="contact-email">Email address</label>
        <input {...field("email")} type="email" autoComplete="email" spellCheck={false} />
        {note("email")}
      </div>
      <div className={styles.field}>
        <label htmlFor="contact-message">Message</label>
        <textarea {...field("message")} rows={7} />
        {note("message")}
      </div>
      <div className={styles.trap} aria-hidden="true">
        <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      {turnstileSiteKey && (
        <TurnstileCheck key={attempt} siteKey={turnstileSiteKey} onToken={setToken} />
      )}
      <div>
        <button type="submit" className="site-btn" aria-disabled={isPending}>
          {isPending ? "Sending" : "Send Message"}
        </button>
      </div>
    </form>
  );
}
