"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { UserNotification, UserRole } from "@/types/auth";

export interface NavbarUserSummary {
  id: string;
  fullName: string | null;
  email: string | null;
  avatarUrl: string | null;
  provider: string | null;
  role?: UserRole | null;
}

interface NavbarUserMenuProps {
  initialUser: NavbarUserSummary | null;
  initialUnreadCount?: number;
}

function getInitials(name: string | null, email: string | null): string {
  const source = name?.trim() || email?.trim() || "U";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatRelativeTime(isoDate: string): string {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return "";
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export default function NavbarUserMenu({
  initialUser,
  initialUnreadCount = 0,
}: NavbarUserMenuProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [unreadOverride, setUnreadOverride] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [notificationsLoaded, setNotificationsLoaded] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const user = signedOut ? null : initialUser;
  const unreadCount = signedOut ? 0 : (unreadOverride ?? initialUnreadCount);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function loadNotifications() {
    if (loadingNotifications) return;
    setLoadingNotifications(true);
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const data: unknown = await response.json();
      if (
        typeof data === "object" &&
        data !== null &&
        "notifications" in data &&
        Array.isArray(data.notifications)
      ) {
        setNotifications(data.notifications as UserNotification[]);
      }
      if (
        typeof data === "object" &&
        data !== null &&
        "unreadCount" in data &&
        typeof data.unreadCount === "number"
      ) {
        setUnreadOverride(data.unreadCount);
      }
      setNotificationsLoaded(true);
    } finally {
      setLoadingNotifications(false);
    }
  }

  function handleToggle() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && !notificationsLoaded) {
      void loadNotifications();
    }
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0) return;
    setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
    setUnreadOverride(0);

    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
  }

  async function handleMarkSingleRead(notificationId: string) {
    const target = notifications.find((item) => item.id === notificationId);
    if (!target || target.is_read) return;

    setNotifications((prev) =>
      prev.map((item) =>
        item.id === notificationId ? { ...item, is_read: true } : item,
      ),
    );
    setUnreadOverride((prev) =>
      Math.max(0, (prev ?? initialUnreadCount) - 1),
    );

    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: notificationId }),
    });
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
      setOpen(false);
      setSignedOut(true);
      setUnreadOverride(0);
      setNotifications([]);
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  if (!user) {
    return (
      <Link
        href="/signin"
        className="inline-flex min-h-9 items-center justify-center rounded-full border border-accent/45 bg-accent/10 px-4 py-1.5 text-sm font-semibold text-accent no-underline transition hover:bg-accent hover:text-[#08120f]"
      >
        Sign in
      </Link>
    );
  }

  const showAvatarImage = Boolean(user.avatarUrl) && !avatarFailed;
  const providerLabel =
    user.provider?.toLowerCase() === "google" ? "Google" : "Email";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Open user menu"
        className="relative flex size-9 cursor-pointer items-center justify-center overflow-visible rounded-full border border-glass-border bg-white/10 text-xs font-semibold text-white transition hover:border-accent"
      >
        <span className="flex size-full items-center justify-center overflow-hidden rounded-full">
          {showAvatarImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatarUrl ?? undefined}
              alt={user.fullName || "User profile avatar"}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="size-full object-cover"
            />
          ) : (
            <span>{getInitials(user.fullName, user.email)}</span>
          )}
        </span>
        {unreadCount > 0 && (
          <span
            aria-label={`${unreadCount} unread notifications`}
            className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-accent ring-2 ring-[#0f0f0f]"
          />
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account menu"
          className="absolute right-0 mt-3 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/15 bg-[#15181c]/95 text-slate-100 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center gap-3 border-b border-white/10 p-4">
            <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-white/10 text-sm font-semibold text-accent">
              {showAvatarImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatarUrl ?? undefined}
                  alt={user.fullName || "User profile avatar"}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="size-full object-cover"
                />
              ) : (
                <span>{getInitials(user.fullName, user.email)}</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {user.fullName || "Signed in user"}
              </p>
              <p className="truncate text-xs text-slate-400">
                {user.email || ""}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-accent">
              {providerLabel}
            </span>
          </div>

          <div className="border-b border-white/10 p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                    {unreadCount}
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-accent hover:underline"
                >
                  Mark all read
                </button>
              )}
            </div>

            {loadingNotifications ? (
              <p className="px-1 py-2 text-xs text-slate-400">
                Loading notifications…
              </p>
            ) : notifications.length === 0 ? (
              <p className="px-1 py-2 text-xs text-slate-400">
                You&apos;re all caught up.
              </p>
            ) : (
              <ul className="m-0 max-h-48 list-none space-y-1.5 overflow-y-auto p-0">
                {notifications.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void handleMarkSingleRead(item.id)}
                      className={`w-full cursor-pointer rounded-xl border px-3 py-2 text-left transition ${
                        item.is_read
                          ? "border-transparent bg-white/[0.02] text-slate-400 hover:bg-white/[0.05]"
                          : "border-accent/25 bg-accent/[0.07] text-slate-100 hover:bg-accent/[0.12]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold">
                          {item.title}
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-slate-300">
                        {item.message}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-1 p-2">
            {user.role === "owner" && (
              <Link
                href="/owner/updates"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-semibold text-accent no-underline transition hover:bg-accent/10"
              >
                <span>Send Update (Owner)</span>
                <span aria-hidden="true" className="text-xs">
                  →
                </span>
              </Link>
            )}
            <Link
              href="/updates"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-slate-200 no-underline transition hover:bg-white/[0.07] hover:text-white"
            >
              <span>Updates &amp; Follow</span>
              <span aria-hidden="true" className="text-xs text-slate-400">
                →
              </span>
            </Link>
            <Link
              href="/account"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-slate-200 no-underline transition hover:bg-white/[0.07] hover:text-white"
            >
              <span>Account &amp; Profile</span>
              <span aria-hidden="true" className="text-xs text-slate-400">
                →
              </span>
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className="flex w-full cursor-pointer items-center justify-between rounded-xl border-0 bg-transparent px-3 py-2 text-left text-sm font-medium text-rose-300 transition hover:bg-rose-500/10 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>{signingOut ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
