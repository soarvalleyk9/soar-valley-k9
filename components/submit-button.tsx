"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  pendingLabel = "Please wait…",
  variant = "primary",
  name,
  value,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "quiet";
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={`btn btn-${variant} btn-block`} disabled={pending} type="submit" name={name} value={value}>
      {pending ? pendingLabel : children}
    </button>
  );
}
