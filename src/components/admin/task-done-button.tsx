"use client";
import { useFormStatus } from "react-dom";

export function TaskDoneButton({ label, task }: { label: string; task: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={`${label}: ${task}`}
      className="min-h-11 rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50"
    >
      {pending ? "Saving" : label}
    </button>
  );
}
