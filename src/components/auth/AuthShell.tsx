import Link from "next/link";
import type { ReactNode } from "react";

interface AuthShellProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

export default function AuthShell({
  eyebrow,
  title,
  description,
  children,
  footer,
}: AuthShellProps) {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#101316] dark:text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="text-sm font-medium text-slate-600 no-underline transition hover:text-teal-700 dark:text-slate-300 dark:hover:text-accent"
          >
            ← Back to portfolio
          </Link>
          <Link
            href="/"
            className="text-sm font-bold tracking-wide text-teal-700 no-underline dark:text-accent"
          >
            SKR
          </Link>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-white/10 dark:bg-[#181c20]">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-teal-700 dark:text-accent">
            {eyebrow}
          </p>
          <h1 className="font-[var(--font-inter)] text-2xl font-semibold tracking-tight">
            {title}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
            {description}
          </p>

          <div className="mt-6">{children}</div>
        </section>

        {footer && (
          <div className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
            {footer}
          </div>
        )}
      </div>
    </main>
  );
}
