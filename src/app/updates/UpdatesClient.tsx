"use client";

import Link from "next/link";
import { useState } from "react";
import NavbarUserMenu, {
  type NavbarUserSummary,
} from "@/components/auth/NavbarUserMenu";
import type { FollowPreferences, PortfolioUpdate } from "@/types/auth";

interface UpdatesClientProps {
  initialUser: NavbarUserSummary | null;
  initialUnreadCount: number;
  initialFollow: FollowPreferences;
  initialUpdates: PortfolioUpdate[];
  vapidPublicKey: string;
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll("-", "+").replaceAll("_", "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

function formatDate(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

export default function UpdatesClient({
  initialUser,
  initialUnreadCount,
  initialFollow,
  initialUpdates,
  vapidPublicKey,
}: UpdatesClientProps) {
  const [follow, setFollow] = useState<FollowPreferences>(initialFollow);
  const [busyFollow, setBusyFollow] = useState(false);
  const [busyPush, setBusyPush] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function handleToggleFollow() {
    if (!initialUser || busyFollow) return;
    setBusyFollow(true);
    setStatusMessage("");
    setErrorMessage("");

    try {
      const nextFollowing = !follow.following;
      const response = await fetch("/api/follow", {
        method: nextFollowing ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: nextFollowing
          ? JSON.stringify({
              emailEnabled: follow.emailEnabled,
              pushEnabled: follow.pushEnabled,
            })
          : undefined,
      });

      const result: unknown = await response.json();
      const record =
        typeof result === "object" && result !== null
          ? (result as Record<string, unknown>)
          : {};
      const message =
        typeof record.message === "string"
          ? record.message
          : "Could not update follow status.";

      if (!response.ok) {
        setErrorMessage(message);
        return;
      }

      setFollow((prev) => ({
        ...prev,
        following: nextFollowing,
        followerCount: Math.max(
          0,
          prev.followerCount + (nextFollowing ? 1 : -1),
        ),
      }));
      setStatusMessage(message);
    } catch {
      setErrorMessage("Network error. Please try again.");
    } finally {
      setBusyFollow(false);
    }
  }

  async function handleToggleEmail(nextValue: boolean) {
    if (!initialUser || !follow.following || busyFollow) return;
    setBusyFollow(true);
    setStatusMessage("");
    setErrorMessage("");

    try {
      const response = await fetch("/api/follow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emailEnabled: nextValue,
          pushEnabled: follow.pushEnabled,
        }),
      });
      const result: unknown = await response.json();
      const record =
        typeof result === "object" && result !== null
          ? (result as Record<string, unknown>)
          : {};
      if (!response.ok) {
        setErrorMessage(
          typeof record.message === "string"
            ? record.message
            : "Could not update email preference.",
        );
        return;
      }
      setFollow((prev) => ({ ...prev, emailEnabled: nextValue }));
      setStatusMessage(
        nextValue
          ? "Email updates enabled."
          : "Email updates paused.",
      );
    } catch {
      setErrorMessage("Network error. Please try again.");
    } finally {
      setBusyFollow(false);
    }
  }

  async function handleEnablePush() {
    if (!initialUser || busyPush) return;
    setStatusMessage("");
    setErrorMessage("");

    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      setErrorMessage("Browser push notifications are not supported on this device.");
      return;
    }

    if (!vapidPublicKey) {
      setErrorMessage(
        "Web push keys (NEXT_PUBLIC_VAPID_PUBLIC_KEY) are not configured yet. In-app and email notifications are still available.",
      );
      return;
    }

    setBusyPush(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setErrorMessage(
          "Notification permission was denied. Allow notifications in browser settings to receive push alerts.",
        );
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });

      const result: unknown = await response.json();
      const record =
        typeof result === "object" && result !== null
          ? (result as Record<string, unknown>)
          : {};
      const message =
        typeof record.message === "string"
          ? record.message
          : "Could not enable push notifications.";

      if (!response.ok) {
        setErrorMessage(message);
        return;
      }

      setFollow((prev) => ({
        ...prev,
        following: true,
        pushEnabled: true,
        hasPushSubscription: true,
        followerCount: prev.following
          ? prev.followerCount
          : prev.followerCount + 1,
      }));
      setStatusMessage(message);
    } catch {
      setErrorMessage("Could not register browser push notifications.");
    } finally {
      setBusyPush(false);
    }
  }

  async function handleDisablePush() {
    if (!initialUser || busyPush) return;
    setBusyPush(true);
    setStatusMessage("");
    setErrorMessage("");

    try {
      let endpoint = "";
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration("/sw.js");
        const existing = await registration?.pushManager.getSubscription();
        if (existing) {
          endpoint = existing.endpoint;
          await existing.unsubscribe();
        }
      }

      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });

      if (follow.following) {
        await fetch("/api/follow", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            emailEnabled: follow.emailEnabled,
            pushEnabled: false,
          }),
        });
      }

      setFollow((prev) => ({
        ...prev,
        pushEnabled: false,
        hasPushSubscription: false,
      }));
      setStatusMessage("Browser push notifications disabled.");
    } catch {
      setErrorMessage("Could not disable push notifications.");
    } finally {
      setBusyPush(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#101316] dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-white/10 dark:bg-[#101316]/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-3.5">
          <Link
            href="/"
            className="text-sm font-medium text-slate-600 no-underline transition hover:text-teal-700 dark:text-slate-300 dark:hover:text-accent"
          >
            ← Back to portfolio
          </Link>
          <div className="flex items-center gap-3">
            <NavbarUserMenu
              key={initialUser?.id ?? "guest"}
              initialUser={initialUser}
              initialUnreadCount={initialUnreadCount}
            />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-8 px-5 py-10 sm:py-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-white/10 dark:bg-[#181c20]">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700 dark:text-accent">
                Updates &amp; Follow
              </p>
              <h1 className="mt-1 font-[var(--font-inter)] text-2xl font-semibold tracking-tight sm:text-3xl">
                Stay updated on new projects &amp; releases
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600 dark:text-slate-400">
                Follow Sujan Kumar Roy to receive announcements via browser push
                notifications, email, and your in-app notifications feed.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-[#111518] dark:text-slate-300">
              {follow.followerCount}{" "}
              {follow.followerCount === 1 ? "follower" : "followers"}
            </span>
          </div>

          {!initialUser ? (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#111518]">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Sign in with Google or email to follow and choose email or push
                notifications.
              </p>
              <Link
                href="/signin?next=/updates"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white no-underline transition hover:bg-teal-800 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
              >
                Sign in to follow
              </Link>
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggleFollow()}
                  disabled={busyFollow}
                  className={`min-h-11 cursor-pointer rounded-xl px-5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    follow.following
                      ? "border border-slate-300 bg-white text-slate-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-white/15 dark:bg-[#111518] dark:text-slate-100 dark:hover:border-rose-400/30 dark:hover:bg-[#2b171b] dark:hover:text-rose-200"
                      : "bg-teal-700 text-white hover:bg-teal-800 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
                  }`}
                >
                  {busyFollow
                    ? "Updating…"
                    : follow.following
                      ? "Following ✓ (Unfollow)"
                      : "Follow Sujan"}
                </button>
              </div>

              {follow.following && (
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:grid-cols-2 dark:border-white/10 dark:bg-[#111518]">
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-transparent p-2 transition hover:bg-white dark:hover:bg-white/[0.03]">
                    <input
                      type="checkbox"
                      checked={follow.emailEnabled}
                      disabled={busyFollow}
                      onChange={(event) =>
                        void handleToggleEmail(event.target.checked)
                      }
                      className="mt-1 size-4 accent-teal-700 dark:accent-accent"
                    />
                    <span>
                      <span className="block text-sm font-semibold">
                        Email updates
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                        Deliver updates to {initialUser.email} via{" "}
                        <code>hello@sujanroy.in</code>.
                      </span>
                    </span>
                  </label>

                  <div className="flex flex-col justify-between gap-2 rounded-xl p-2">
                    <div>
                      <span className="block text-sm font-semibold">
                        Browser push notifications
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                        {follow.hasPushSubscription && follow.pushEnabled
                          ? "Enabled on this browser."
                          : "Receive real-time alerts in your browser."}
                      </span>
                    </div>
                    <div>
                      {follow.hasPushSubscription && follow.pushEnabled ? (
                        <button
                          type="button"
                          onClick={() => void handleDisablePush()}
                          disabled={busyPush}
                          className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-white/15 dark:bg-[#181c20] dark:text-slate-200 dark:hover:bg-white/10"
                        >
                          {busyPush ? "Disabling…" : "Disable push on this browser"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleEnablePush()}
                          disabled={busyPush}
                          className="cursor-pointer rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
                        >
                          {busyPush ? "Enabling…" : "Enable push notifications"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {statusMessage && (
            <p
              role="status"
              className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200"
            >
              {statusMessage}
            </p>
          )}
          {errorMessage && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-[#2b171b] dark:text-rose-200"
            >
              {errorMessage}
            </p>
          )}
        </section>

        <section className="space-y-4">
          <h2 className="font-[var(--font-inter)] text-lg font-semibold">
            Recent updates
          </h2>

          {initialUpdates.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-[#181c20] dark:text-slate-400">
              No updates published yet. Follow above to be notified when the
              first update drops.
            </div>
          ) : (
            <div className="space-y-4">
              {initialUpdates.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#181c20]"
                >
                  <p className="text-xs font-medium text-teal-700 dark:text-accent">
                    {formatDate(item.published_at)}
                  </p>
                  <h3 className="mt-1.5 font-[var(--font-inter)] text-lg font-semibold">
                    {item.title}
                  </h3>
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600 dark:text-slate-300">
                    {item.body}
                  </p>
                  {item.link_url && (
                    <div className="mt-4">
                      {item.link_url.startsWith("/") ? (
                        <Link
                          href={item.link_url}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
                        >
                          Open link →
                        </Link>
                      ) : (
                        <a
                          href={item.link_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
                        >
                          Open link ↗
                        </a>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
