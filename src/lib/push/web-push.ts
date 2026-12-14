import { sendNotification, setVapidDetails } from "web-push";

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function getVapidConfig(): VapidConfig | null {
  if (typeof window !== "undefined") {
    throw new Error("VAPID private key must never be accessed in the browser.");
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const defaultFrom = process.env.DEFAULT_FROM_EMAIL?.trim() || "hello@sujanroy.in";
  const subject =
    process.env.VAPID_SUBJECT?.trim() || `mailto:${defaultFrom}`;

  if (!publicKey || !privateKey) {
    return null;
  }

  return { publicKey, privateKey, subject };
}

export function isWebPushConfigured(): boolean {
  return getVapidConfig() !== null;
}

export function validatePushSubscriptionInput(input: unknown): {
  subscription: StoredPushSubscription | null;
  error: string | null;
} {
  if (typeof input !== "object" || input === null) {
    return { subscription: null, error: "Invalid push subscription payload." };
  }

  const record = input as Record<string, unknown>;
  const endpoint = typeof record.endpoint === "string" ? record.endpoint.trim() : "";
  const keys =
    typeof record.keys === "object" && record.keys !== null
      ? (record.keys as Record<string, unknown>)
      : null;
  const p256dh = keys && typeof keys.p256dh === "string" ? keys.p256dh.trim() : "";
  const auth = keys && typeof keys.auth === "string" ? keys.auth.trim() : "";

  if (!endpoint || endpoint.length > 1000) {
    return { subscription: null, error: "Invalid push endpoint." };
  }

  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== "https:") {
      return { subscription: null, error: "Push endpoint must use https://." };
    }
  } catch {
    return { subscription: null, error: "Invalid push endpoint URL." };
  }

  if (!p256dh || p256dh.length > 512 || !auth || auth.length > 512) {
    return { subscription: null, error: "Missing push encryption keys." };
  }

  return {
    subscription: { endpoint, p256dh, auth },
    error: null,
  };
}

export async function sendWebPushBroadcast(
  subscriptions: StoredPushSubscription[],
  payload: { title: string; body: string; url: string },
): Promise<{
  sent: number;
  failed: number;
  goneEndpoints: string[];
}> {
  const config = getVapidConfig();
  if (!config || subscriptions.length === 0) {
    return { sent: 0, failed: 0, goneEndpoints: [] };
  }

  setVapidDetails(config.subject, config.publicKey, config.privateKey);
  const message = JSON.stringify(payload);

  const results = await Promise.allSettled(
    subscriptions.map((sub) =>
      sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        message,
        { TTL: 60 * 60 * 24 },
      ),
    ),
  );

  let sent = 0;
  let failed = 0;
  const goneEndpoints: string[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      sent += 1;
      return;
    }

    failed += 1;
    const reason = result.reason as { statusCode?: number } | undefined;
    if (reason?.statusCode === 404 || reason?.statusCode === 410) {
      goneEndpoints.push(subscriptions[index].endpoint);
    }
  });

  return { sent, failed, goneEndpoints };
}
