"use client";

import { useState, type MouseEvent } from "react";

interface GoogleSignInButtonProps {
  nextPath: string;
  disabled?: boolean;
  label?: string;
}

export default function GoogleSignInButton({
  nextPath,
  disabled = false,
  label = "Continue with Google",
}: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false);

  const params = new URLSearchParams({
    provider: "google",
    next: nextPath,
  });
  const href = `/api/auth/oauth?${params.toString()}`;
  const isDisabled = disabled || loading;

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (isDisabled) {
      event.preventDefault();
      return;
    }
    setLoading(true);
  }

  return (
    <a
      href={href}
      onClick={handleClick}
      aria-disabled={isDisabled ? "true" : undefined}
      tabIndex={isDisabled ? -1 : undefined}
      className={`flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 no-underline transition hover:bg-slate-50 dark:border-white/15 dark:bg-[#111518] dark:text-slate-100 dark:hover:bg-white/[0.06] ${
        isDisabled ? "pointer-events-none opacity-50" : "cursor-pointer"
      }`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.72-2.46 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.04 21.15 7.2 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.03 14.02c-.25-.74-.39-1.53-.39-2.34 0-.81.14-1.6.39-2.34V6.2H1.03C.37 7.51 0 8.99 0 11.68s.37 4.17 1.03 5.48l4-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.2 0 3.04 2.85 1.03 6.2l4 3.14C6.01 6.94 8.76 4.75 12 4.75Z"
        />
      </svg>
      <span>{loading ? "Redirecting to Google…" : label}</span>
    </a>
  );
}
