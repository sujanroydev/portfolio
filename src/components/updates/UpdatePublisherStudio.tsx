"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import type { PortfolioUpdate } from "@/types/auth";

interface FollowerStats {
  totalFollowers: number;
  emailFollowers: number;
  pushFollowers: number;
  activePushDevices: number;
}

interface Capabilities {
  databaseConfigured: boolean;
  resendConfigured: boolean;
  vapidConfigured: boolean;
}

interface UpdatePublisherStudioProps {
  apiEndpoint: "/api/owner/updates" | "/api/mail/updates";
  signOutEndpoint: "/api/auth/signout" | "/api/mail/auth";
  signOutMethod: "POST" | "DELETE";
  backHref: string;
  backLabel: string;
  badgeLabel: string;
  ownerEmail?: string | null;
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

export default function UpdatePublisherStudio({
  apiEndpoint,
  signOutEndpoint,
  signOutMethod,
  backHref,
  backLabel,
  badgeLabel,
  ownerEmail,
}: UpdatePublisherStudioProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [sendPush, setSendPush] = useState(true);

  const [updates, setUpdates] = useState<PortfolioUpdate[]>([]);
  const [stats, setStats] = useState<FollowerStats>({
    totalFollowers: 0,
    emailFollowers: 0,
    pushFollowers: 0,
    activePushDevices: 0,
  });
  const [capabilities, setCapabilities] = useState<Capabilities>({
    databaseConfigured: false,
    resendConfigured: false,
    vapidConfigured: false,
  });
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        const response = await fetch(apiEndpoint, { cache: "no-store" });
        if (response.status === 401 || response.status === 403) {
          router.refresh();
          return;
        }
        if (!response.ok) return;
        const data = (await response.json()) as {
          updates?: PortfolioUpdate[];
          stats?: FollowerStats;
          capabilities?: Capabilities;
        };
        if (!active) return;
        if (Array.isArray(data.updates)) setUpdates(data.updates);
        if (data.stats) setStats(data.stats);
        if (data.capabilities) setCapabilities(data.capabilities);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDashboard();
    return () => {
      active = false;
    };
  }, [apiEndpoint, router]);

  async function handlePublish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (publishing) return;

    setPublishing(true);
    setStatusMessage("");
    setErrorMessage("");

    try {
      const response = await fetch(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          linkUrl,
          sendEmail,
          sendPush,
        }),
      });

      const result = (await response.json()) as {
        message?: string;
        update?: PortfolioUpdate;
        delivery?: {
          notificationsCreated: number;
          emailsSent: number;
          emailsFailed: number;
          pushesSent: number;
          pushesFailed: number;
        };
      };

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          router.refresh();
          return;
        }
        setErrorMessage(result.message || "Could not publish update.");
        return;
      }

      if (result.update) {
        setUpdates((prev) => [result.update!, ...prev]);
      }

      const d = result.delivery;
      const summary = d
        ? ` In-app notifications: ${d.notificationsCreated}, Emails sent: ${d.emailsSent}${d.emailsFailed ? ` (${d.emailsFailed} failed)` : ""}, Push sent: ${d.pushesSent}${d.pushesFailed ? ` (${d.pushesFailed} failed)` : ""}.`
        : "";
      setStatusMessage((result.message || "Update published.") + summary);
      setTitle("");
      setBody("");
      setLinkUrl("");
    } catch {
      setErrorMessage("Could not reach the updates service. Try again.");
    } finally {
      setPublishing(false);
    }
  }

  async function handleDelete(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    setErrorMessage("");
    try {
      const response = await fetch(apiEndpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (response.ok) {
        setUpdates((prev) => prev.filter((item) => item.id !== id));
      } else {
        setErrorMessage("Could not delete update.");
      }
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch(signOutEndpoint, { method: signOutMethod });
      if (signOutEndpoint === "/api/auth/signout") {
        router.replace("/");
      }
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#101316] dark:text-slate-100">
      <div className="mx-auto max-w-5xl px-5 pb-16 pt-7 sm:px-8 sm:pt-10">
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 no-underline transition hover:text-teal-700 dark:text-slate-300 dark:hover:text-accent"
            >
              {backLabel}
            </Link>
            <Link
              href="/updates"
              className="text-sm font-medium text-teal-700 no-underline hover:underline dark:text-accent"
            >
              View public /updates ↗
            </Link>
          </div>
          <div className="flex items-center gap-3">
            {ownerEmail && (
              <span className="hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
                {ownerEmail}
              </span>
            )}
            <span className="rounded-full border border-teal-600/30 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 dark:border-accent/30 dark:bg-accent/10 dark:text-accent">
              {badgeLabel}
            </span>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className="cursor-pointer rounded-lg border-0 bg-transparent px-2 py-1 text-sm font-medium text-slate-600 transition hover:text-rose-700 disabled:opacity-50 dark:text-slate-300 dark:hover:text-rose-300"
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </header>

        <div className="mb-8 max-w-2xl">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-teal-700 dark:text-accent">
            Owner broadcast
          </p>
          <h1 className="font-[var(--font-inter)] text-3xl font-semibold tracking-tight">
            Send an update to followers
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
            Publish announcements to your portfolio feed and notify followers
            via email and browser push notifications.
          </p>
        </div>

        <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            ["Followers", stats.totalFollowers],
            ["Email enabled", stats.emailFollowers],
            ["Push enabled", stats.pushFollowers],
            ["Push devices", stats.activePushDevices],
          ].map(([label, value]) => (
            <div
              key={String(label)}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#181c20]"
            >
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {label}
              </p>
              <p className="mt-1 text-2xl font-semibold">
                {loading ? "—" : value}
              </p>
            </div>
          ))}
        </div>

        {!loading && !capabilities.databaseConfigured && (
          <p
            role="alert"
            className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-300/20 dark:bg-amber-300/10 dark:text-amber-200"
          >
            Configure <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>SUPABASE_SERVICE_ROLE_KEY</code> to publish and store
            follower updates.
          </p>
        )}

        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <form
            onSubmit={handlePublish}
            className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 dark:border-white/10 dark:bg-[#181c20]"
          >
            <div>
              <label
                htmlFor="update-title"
                className="mb-1.5 block text-sm font-medium"
              >
                Update title
              </label>
              <input
                id="update-title"
                type="text"
                required
                minLength={3}
                maxLength={140}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Shipped Chrona v2.0 & portfolio authentication"
                className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm outline-none transition focus:border-teal-600 dark:border-white/10 dark:bg-[#111518] dark:focus:border-accent"
              />
            </div>

            <div>
              <label
                htmlFor="update-body"
                className="mb-1.5 block text-sm font-medium"
              >
                Message
              </label>
              <textarea
                id="update-body"
                required
                minLength={5}
                maxLength={5000}
                rows={6}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Share what's new with your followers…"
                className="w-full resize-y rounded-xl border border-slate-200 bg-white p-3.5 text-sm leading-6 outline-none transition focus:border-teal-600 dark:border-white/10 dark:bg-[#111518] dark:focus:border-accent"
              />
            </div>

            <div>
              <label
                htmlFor="update-link"
                className="mb-1.5 block text-sm font-medium"
              >
                Link URL{" "}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  (optional, https:// or /path)
                </span>
              </label>
              <input
                id="update-link"
                type="text"
                maxLength={500}
                value={linkUrl}
                onChange={(event) => setLinkUrl(event.target.value)}
                placeholder="/chrona or https://sujanroy.in/projects"
                className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm outline-none transition focus:border-teal-600 dark:border-white/10 dark:bg-[#111518] dark:focus:border-accent"
              />
            </div>

            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-[#111518]">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Delivery channels
              </p>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={sendPush}
                  onChange={(event) => setSendPush(event.target.checked)}
                  className="size-4 accent-teal-700 dark:accent-accent"
                />
                <span>
                  Send browser push notifications{" "}
                  {!loading && !capabilities.vapidConfigured && (
                    <span className="text-xs text-amber-600 dark:text-amber-300">
                      (VAPID keys not set)
                    </span>
                  )}
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(event) => setSendEmail(event.target.checked)}
                  className="size-4 accent-teal-700 dark:accent-accent"
                />
                <span>
                  Send email via Resend (<code>hello@sujanroy.in</code>){" "}
                  {!loading && !capabilities.resendConfigured && (
                    <span className="text-xs text-amber-600 dark:text-amber-300">
                      (Resend not configured)
                    </span>
                  )}
                </span>
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Followers also receive this in their in-app notifications menu
                and on <code>/updates</code>.
              </p>
            </div>

            <button
              type="submit"
              disabled={publishing || !capabilities.databaseConfigured}
              className="min-h-12 w-full cursor-pointer rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
            >
              {publishing ? "Publishing & notifying…" : "Publish update"}
            </button>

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

          <section className="space-y-4">
            <h2 className="font-[var(--font-inter)] text-lg font-semibold">
              Published history
            </h2>
            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-white/10 dark:bg-[#181c20] dark:text-slate-400">
                Loading published updates…
              </div>
            ) : updates.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-white/10 dark:bg-[#181c20] dark:text-slate-400">
                No updates published yet.
              </div>
            ) : (
              <div className="space-y-3">
                {updates.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#181c20]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-teal-700 dark:text-accent">
                          {formatDate(item.published_at)}
                        </p>
                        <h3 className="mt-1 text-sm font-semibold">
                          {item.title}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        disabled={deletingId === item.id}
                        className="shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-transparent px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-rose-300 hover:text-rose-700 disabled:opacity-50 dark:border-white/10 dark:text-slate-400 dark:hover:border-rose-400/30 dark:hover:text-rose-300"
                      >
                        {deletingId === item.id ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                    <p className="mt-2 line-clamp-3 whitespace-pre-line text-xs leading-5 text-slate-600 dark:text-slate-300">
                      {item.body}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="rounded-full border border-slate-200 px-2.5 py-0.5 dark:border-white/10">
                        Emails sent: {item.emails_sent ?? 0}
                      </span>
                      <span className="rounded-full border border-slate-200 px-2.5 py-0.5 dark:border-white/10">
                        Push sent: {item.pushes_sent ?? 0}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
