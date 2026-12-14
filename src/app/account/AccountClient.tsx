"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  sanitizeFullName,
  validateAvatarUrl,
  validateFullName,
} from "@/lib/auth/validation";
import type { Profile } from "@/types/auth";

interface AccountClientProps {
  initialProfile: Profile;
}

function getInitials(name: string | null, email: string | null): string {
  const source = name?.trim() || email?.trim() || "U";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatProvider(provider: string | null): string {
  if (!provider) return "Email & Password";
  if (provider.toLowerCase() === "google") return "Google";
  if (provider.toLowerCase() === "email") return "Email & Password";
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

function formatCreatedAt(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      dateStyle: "long",
      timeZone: "UTC",
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

export default function AccountClient({ initialProfile }: AccountClientProps) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [fullName, setFullName] = useState(initialProfile.full_name ?? "");
  const [avatarUrl, setAvatarUrl] = useState(initialProfile.avatar_url ?? "");
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    avatarUrl?: string;
  }>({});
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || signingOut) return;

    const nextErrors: { fullName?: string; avatarUrl?: string } = {};
    const nameError = validateFullName(fullName);
    if (nameError) nextErrors.fullName = nameError;

    const avatarCheck = validateAvatarUrl(avatarUrl);
    if (avatarCheck.error) nextErrors.avatarUrl = avatarCheck.error;

    if (nextErrors.fullName || nextErrors.avatarUrl) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setStatusMessage("");
    setErrorMessage("");
    setSaving(true);

    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: sanitizeFullName(fullName),
          avatarUrl: avatarCheck.value ?? "",
        }),
      });

      const result: unknown = await response.json();
      const record =
        typeof result === "object" && result !== null
          ? (result as Record<string, unknown>)
          : {};
      const message =
        typeof record.message === "string"
          ? record.message
          : "Could not save profile changes.";

      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/signin?next=/account");
          return;
        }
        setErrorMessage(message);
        return;
      }

      if (typeof record.profile === "object" && record.profile !== null) {
        const updated = record.profile as Profile;
        setProfile(updated);
        setFullName(updated.full_name ?? "");
        setAvatarUrl(updated.avatar_url ?? "");
        setAvatarFailed(false);
      }

      setStatusMessage(message);
      router.refresh();
    } catch {
      setErrorMessage("Could not reach the profile service. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setErrorMessage("");

    let destination = "/";
    try {
      const response = await fetch("/api/auth/signout", { method: "POST" });
      const result: unknown = await response.json();
      if (
        typeof result === "object" &&
        result !== null &&
        "redirectTo" in result &&
        typeof result.redirectTo === "string"
      ) {
        destination = result.redirectTo;
      }
    } catch {
      // Fall back to homepage
    } finally {
      router.replace(destination);
      router.refresh();
    }
  }

  const displayedAvatar = avatarUrl.trim() && !avatarFailed ? avatarUrl.trim() : null;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#101316] dark:text-slate-100">
      <div className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/"
            className="text-sm font-medium text-slate-600 no-underline transition hover:text-teal-700 dark:text-slate-300 dark:hover:text-accent"
          >
            ← Back to portfolio
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="min-h-10 cursor-pointer rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#181c20] dark:text-slate-200 dark:hover:border-rose-400/30 dark:hover:bg-[#2b171b] dark:hover:text-rose-200"
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-white/10 dark:bg-[#181c20]">
          <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-center dark:border-white/10">
            <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-teal-50 text-xl font-semibold text-teal-800 dark:border-white/10 dark:bg-[#111518] dark:text-accent">
              {displayedAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={displayedAvatar}
                  alt={profile.full_name || "Profile avatar"}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="size-full object-cover"
                />
              ) : (
                <span>{getInitials(profile.full_name, profile.email)}</span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700 dark:text-accent">
                Account
              </p>
              <h1 className="mt-1 truncate font-[var(--font-inter)] text-2xl font-semibold tracking-tight">
                {profile.full_name || "Unnamed user"}
              </h1>
              <p className="mt-1 truncate text-sm text-slate-600 dark:text-slate-400">
                {profile.email}
              </p>
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3 dark:border-white/10 dark:bg-[#111518]">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Email
              </dt>
              <dd className="mt-1 truncate text-sm font-medium">
                {profile.email || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Provider
              </dt>
              <dd className="mt-1 text-sm font-medium">
                {formatProvider(profile.provider)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Member since
              </dt>
              <dd className="mt-1 text-sm font-medium">
                {formatCreatedAt(profile.created_at)}
              </dd>
            </div>
          </dl>

          <form onSubmit={handleSave} noValidate className="mt-6 space-y-4">
            <h2 className="text-base font-semibold">Profile details</h2>

            <div>
              <label
                htmlFor="account-full-name"
                className="mb-1.5 block text-sm font-medium"
              >
                Full name
              </label>
              <input
                id="account-full-name"
                type="text"
                autoComplete="name"
                required
                maxLength={80}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                aria-invalid={fieldErrors.fullName ? "true" : undefined}
                aria-describedby={
                  fieldErrors.fullName ? "account-full-name-error" : undefined
                }
                className={`min-h-12 w-full rounded-xl border bg-white px-3.5 text-sm outline-none transition dark:bg-[#111518] ${
                  fieldErrors.fullName
                    ? "border-rose-400 focus:border-rose-500 dark:border-rose-400/60"
                    : "border-slate-200 focus:border-teal-600 dark:border-white/10 dark:focus:border-accent"
                }`}
              />
              {fieldErrors.fullName && (
                <p
                  id="account-full-name-error"
                  role="alert"
                  className="mt-1.5 text-xs text-rose-600 dark:text-rose-300"
                >
                  {fieldErrors.fullName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="account-avatar-url"
                className="mb-1.5 block text-sm font-medium"
              >
                Profile avatar URL{" "}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  (optional, https://)
                </span>
              </label>
              <input
                id="account-avatar-url"
                type="url"
                maxLength={500}
                value={avatarUrl}
                onChange={(event) => {
                  setAvatarUrl(event.target.value);
                  setAvatarFailed(false);
                }}
                placeholder="https://example.com/avatar.png"
                aria-invalid={fieldErrors.avatarUrl ? "true" : undefined}
                aria-describedby={
                  fieldErrors.avatarUrl ? "account-avatar-url-error" : undefined
                }
                className={`min-h-12 w-full rounded-xl border bg-white px-3.5 text-sm outline-none transition dark:bg-[#111518] ${
                  fieldErrors.avatarUrl
                    ? "border-rose-400 focus:border-rose-500 dark:border-rose-400/60"
                    : "border-slate-200 focus:border-teal-600 dark:border-white/10 dark:focus:border-accent"
                }`}
              />
              {fieldErrors.avatarUrl && (
                <p
                  id="account-avatar-url-error"
                  role="alert"
                  className="mt-1.5 text-xs text-rose-600 dark:text-rose-300"
                >
                  {fieldErrors.avatarUrl}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={saving || signingOut}
                className="min-h-12 cursor-pointer rounded-xl bg-teal-700 px-6 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
              >
                {saving ? "Saving changes…" : "Save changes"}
              </button>
            </div>

            {statusMessage && (
              <p
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200"
              >
                {statusMessage}
              </p>
            )}
            {errorMessage && (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-[#2b171b] dark:text-rose-200"
              >
                {errorMessage}
              </p>
            )}
          </form>
        </section>
      </div>
    </main>
  );
}
