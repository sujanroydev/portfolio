import type { NextRequest } from "next/server";
import { Resend } from "resend";
import {
  authJsonResponse,
  getCanonicalSiteUrl,
  isAuthRateLimited,
} from "@/lib/auth/security";
import { getSafeNextPath } from "@/lib/auth/validation";
import {
  getMailDashboardPassword,
  isSameOrigin,
  MAIL_SESSION_COOKIE,
  verifyMailSession,
} from "@/lib/mail-auth";
import {
  isWebPushConfigured,
  sendWebPushBroadcast,
} from "@/lib/push/web-push";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TITLE_LENGTH = 140;
const MAX_BODY_LENGTH = 5000;
const PUBLISH_RATE_LIMIT = 15;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isAuthorizedDashboard(request: NextRequest): boolean {
  const expectedPassword = getMailDashboardPassword();
  if (!expectedPassword) return false;
  return verifyMailSession(
    request.cookies.get(MAIL_SESSION_COOKIE)?.value,
    expectedPassword,
  );
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sanitizeOptionalLink(raw: string): {
  value: string | null;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null, error: null };
  if (trimmed.length > 500) {
    return { value: null, error: "Link URL must be 500 characters or fewer." };
  }

  if (trimmed.startsWith("/")) {
    const safePath = getSafeNextPath(trimmed, "");
    if (!safePath) {
      return { value: null, error: "Enter a valid relative path or https:// URL." };
    }
    return { value: safePath, error: null };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return { value: null, error: "External links must use https://." };
    }
    if (parsed.username || parsed.password) {
      return { value: null, error: "Link URL must not contain credentials." };
    }
    return { value: parsed.toString(), error: null };
  } catch {
    return { value: null, error: "Enter a valid https:// URL or /path." };
  }
}

function getResendSender(): { apiKey: string; from: string } | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const domain = process.env.EMAIL_DOMAIN?.trim().toLowerCase() || "sujanroy.in";
  const fromEmail =
    process.env.DEFAULT_FROM_EMAIL?.trim().toLowerCase() || `hello@${domain}`;

  if (!apiKey || !fromEmail.endsWith(`@${domain}`)) {
    return null;
  }

  return {
    apiKey,
    from: `Sujan Kumar Roy <${fromEmail}>`,
  };
}

export async function GET(request: NextRequest) {
  if (!isAuthorizedDashboard(request)) {
    return authJsonResponse(
      { message: "Your dashboard session has expired. Sign in again." },
      401,
    );
  }

  const admin = createAdminSupabaseClient();
  const resendConfigured = getResendSender() !== null;
  const vapidConfigured = isWebPushConfigured();

  if (!admin) {
    return authJsonResponse(
      {
        updates: [],
        stats: {
          totalFollowers: 0,
          emailFollowers: 0,
          pushFollowers: 0,
          activePushDevices: 0,
        },
        capabilities: {
          databaseConfigured: false,
          resendConfigured,
          vapidConfigured,
        },
      },
      200,
    );
  }

  const [
    { data: updates },
    { count: totalFollowers },
    { count: emailFollowers },
    { count: pushFollowers },
    { count: activePushDevices },
  ] = await Promise.all([
    admin
      .from("updates")
      .select(
        "id, title, body, link_url, send_email, send_push, emails_sent, pushes_sent, published_at, created_at",
      )
      .order("published_at", { ascending: false })
      .limit(30),
    admin.from("followers").select("user_id", { count: "exact", head: true }),
    admin
      .from("followers")
      .select("user_id", { count: "exact", head: true })
      .eq("email_enabled", true),
    admin
      .from("followers")
      .select("user_id", { count: "exact", head: true })
      .eq("push_enabled", true),
    admin
      .from("push_subscriptions")
      .select("id", { count: "exact", head: true }),
  ]);

  return authJsonResponse(
    {
      updates: updates ?? [],
      stats: {
        totalFollowers: totalFollowers ?? 0,
        emailFollowers: emailFollowers ?? 0,
        pushFollowers: pushFollowers ?? 0,
        activePushDevices: activePushDevices ?? 0,
      },
      capabilities: {
        databaseConfigured: true,
        resendConfigured,
        vapidConfigured,
      },
    },
    200,
  );
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  if (!isAuthorizedDashboard(request)) {
    return authJsonResponse(
      { message: "Your dashboard session has expired. Sign in again." },
      401,
    );
  }

  if (isAuthRateLimited("admin-publish-update", "owner", PUBLISH_RATE_LIMIT)) {
    return authJsonResponse(
      { message: "Too many updates published recently. Please wait a moment." },
      429,
    );
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return authJsonResponse(
      { message: "Supabase database is not configured." },
      503,
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return authJsonResponse({ message: "Invalid update payload." }, 400);
  }

  if (typeof payload !== "object" || payload === null) {
    return authJsonResponse({ message: "Invalid update payload." }, 400);
  }

  const record = payload as Record<string, unknown>;
  const title = (typeof record.title === "string" ? record.title : "")
    .replace(/[\r\n\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const bodyText = (typeof record.body === "string" ? record.body : "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();
  const rawLinkUrl = typeof record.linkUrl === "string" ? record.linkUrl : "";
  const sendEmail = record.sendEmail === true;
  const sendPush = record.sendPush === true;

  if (title.length < 3 || title.length > MAX_TITLE_LENGTH) {
    return authJsonResponse(
      { message: `Title must be 3 to ${MAX_TITLE_LENGTH} characters.` },
      400,
    );
  }

  if (bodyText.length < 5 || bodyText.length > MAX_BODY_LENGTH) {
    return authJsonResponse(
      { message: `Message must be 5 to ${MAX_BODY_LENGTH} characters.` },
      400,
    );
  }

  const linkCheck = sanitizeOptionalLink(rawLinkUrl);
  if (linkCheck.error) {
    return authJsonResponse({ message: linkCheck.error }, 400);
  }

  const now = new Date().toISOString();
  const { data: createdUpdate, error: insertError } = await admin
    .from("updates")
    .insert({
      title,
      body: bodyText,
      link_url: linkCheck.value,
      send_email: sendEmail,
      send_push: sendPush,
      published_at: now,
      created_at: now,
    })
    .select(
      "id, title, body, link_url, send_email, send_push, emails_sent, pushes_sent, published_at, created_at",
    )
    .single();

  if (insertError || !createdUpdate) {
    return authJsonResponse(
      { message: "Could not publish the update to Supabase." },
      500,
    );
  }

  // Fetch all followers for in-app notifications, push, and email delivery.
  const { data: followerRows } = await admin
    .from("followers")
    .select("user_id, email_enabled, push_enabled");
  const followers = followerRows ?? [];

  let notificationsCreated = 0;
  if (followers.length > 0) {
    const preview =
      bodyText.length > 180 ? `${bodyText.slice(0, 177)}...` : bodyText;
    const { error: notifError } = await admin.from("notifications").insert(
      followers.map((f) => ({
        user_id: f.user_id,
        title,
        message: preview,
        type: "update",
        is_read: false,
      })),
    );
    if (!notifError) {
      notificationsCreated = followers.length;
    }
  }

  const siteUrl = getCanonicalSiteUrl(request);
  const updatesPageUrl = `${siteUrl}/updates`;
  const targetUrl =
    linkCheck.value && linkCheck.value.startsWith("/")
      ? `${siteUrl}${linkCheck.value}`
      : linkCheck.value || updatesPageUrl;

  let pushesSent = 0;
  let pushesFailed = 0;
  if (sendPush && isWebPushConfigured()) {
    const pushUserIds = followers
      .filter((f) => f.push_enabled)
      .map((f) => f.user_id);

    if (pushUserIds.length > 0) {
      const { data: subs } = await admin
        .from("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .in("user_id", pushUserIds);

      if (subs && subs.length > 0) {
        const pushResult = await sendWebPushBroadcast(subs, {
          title,
          body:
            bodyText.length > 160 ? `${bodyText.slice(0, 157)}...` : bodyText,
          url: linkCheck.value?.startsWith("/") ? linkCheck.value : "/updates",
        });
        pushesSent = pushResult.sent;
        pushesFailed = pushResult.failed;

        if (pushResult.goneEndpoints.length > 0) {
          await admin
            .from("push_subscriptions")
            .delete()
            .in("endpoint", pushResult.goneEndpoints);
        }
      }
    }
  }

  let emailsSent = 0;
  let emailsFailed = 0;
  const resendConfig = sendEmail ? getResendSender() : null;
  if (sendEmail && resendConfig) {
    const emailUserIds = followers
      .filter((f) => f.email_enabled)
      .map((f) => f.user_id);

    if (emailUserIds.length > 0) {
      const { data: profiles } = await admin
        .from("profiles")
        .select("email, full_name, email_verified")
        .in("id", emailUserIds)
        .eq("email_verified", true)
        .not("email", "is", null);

      const recipients = (profiles ?? []).filter(
        (p): p is { email: string; full_name: string | null; email_verified: boolean } =>
          typeof p.email === "string" && p.email.includes("@"),
      );

      if (recipients.length > 0) {
        const resend = new Resend(resendConfig.apiKey);
        const safeHtmlBody = escapeHtml(bodyText).replaceAll("\n", "<br />");
        const safeHtmlTitle = escapeHtml(title);
        const safeTargetUrl = escapeHtml(targetUrl);
        const safeManageUrl = escapeHtml(updatesPageUrl);

        const emailResults = await Promise.allSettled(
          recipients.map((recipient) => {
            const greeting = recipient.full_name
              ? `Hi ${escapeHtml(recipient.full_name)},`
              : "Hi there,";
            return resend.emails.send({
              from: resendConfig.from,
              to: [recipient.email],
              subject: title,
              html: `
                <div style="font-family:Inter,Arial,sans-serif;max-width:580px;margin:0 auto;padding:28px 24px;background:#ffffff;color:#0f172a;border:1px solid #e2e8f0;border-radius:16px;">
                  <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#0f766e;">Portfolio Update</p>
                  <h1 style="margin:0 0 14px;font-size:22px;font-weight:600;line-height:1.3;">${safeHtmlTitle}</h1>
                  <p style="margin:0 0 14px;font-size:14px;color:#475569;">${greeting}</p>
                  <div style="margin:0 0 24px;font-size:15px;line-height:1.65;color:#1e293b;">${safeHtmlBody}</div>
                  <a href="${safeTargetUrl}" style="display:inline-block;padding:11px 22px;background:#0f766e;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;border-radius:10px;">View update</a>
                  <p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#64748b;">
                    You received this because you follow Sujan Kumar Roy. <a href="${safeManageUrl}" style="color:#0f766e;">Manage notification preferences</a>.
                  </p>
                </div>
              `,
              text: `${title}\n\n${bodyText}\n\nView update: ${targetUrl}\nManage preferences: ${updatesPageUrl}`,
            });
          }),
        );

        for (const result of emailResults) {
          if (result.status === "fulfilled" && !result.value.error) {
            emailsSent += 1;
          } else {
            emailsFailed += 1;
          }
        }
      }
    }
  }

  const { data: finalizedUpdate } = await admin
    .from("updates")
    .update({
      emails_sent: emailsSent,
      pushes_sent: pushesSent,
    })
    .eq("id", createdUpdate.id)
    .select(
      "id, title, body, link_url, send_email, send_push, emails_sent, pushes_sent, published_at, created_at",
    )
    .single();

  return authJsonResponse(
    {
      message: "Update published successfully.",
      update: finalizedUpdate ?? createdUpdate,
      delivery: {
        notificationsCreated,
        emailsSent,
        emailsFailed,
        pushesSent,
        pushesFailed,
      },
    },
    201,
  );
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  if (!isAuthorizedDashboard(request)) {
    return authJsonResponse(
      { message: "Your dashboard session has expired. Sign in again." },
      401,
    );
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return authJsonResponse(
      { message: "Supabase database is not configured." },
      503,
    );
  }

  let id = "";
  try {
    const body: unknown = await request.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "id" in body &&
      typeof body.id === "string"
    ) {
      id = body.id.trim();
    }
  } catch {
    return authJsonResponse({ message: "Invalid request payload." }, 400);
  }

  if (!UUID_PATTERN.test(id)) {
    return authJsonResponse({ message: "Invalid update ID." }, 400);
  }

  const { error } = await admin.from("updates").delete().eq("id", id);
  if (error) {
    return authJsonResponse({ message: "Could not delete update." }, 500);
  }

  return authJsonResponse({ message: "Update deleted." }, 200);
}
