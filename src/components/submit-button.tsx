"use client";

import { useFormStatus } from "react-dom";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Optional label to show while the form's server action runs. */
  pendingLabel?: React.ReactNode;
};

/**
 * Drop-in replacement for `<button type="submit">` inside server-action
 * forms. While the action runs it disables itself (no double submits),
 * shows a spinner, and sets aria-busy so the click is acknowledged
 * immediately.
 */
export function SubmitButton({
  children,
  pendingLabel,
  disabled,
  className = "",
  type = "submit",
  ...rest
}: Props) {
  const { pending } = useFormStatus();
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={`${className} ${pending ? "is-pending" : ""}`}
    >
      {pending && <span className="mip-spinner" aria-hidden="true" />}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
