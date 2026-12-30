import { notificationLink, renderNotification } from "@/lib/notifications/templates";

// Web Push helpers. Push is off unless both VAPID keys are set. A push payload holds a fixed title and body
// and a link built from ids. It never holds user-written text.

const BASE64URL = /^[A-Za-z0-9_-]+$/;

export type SubscriptionResult =
  | { ok: true; endpoint: string; p256dh: string; auth: string }
  | { ok: false; error: string };

export function isPushEnabled(env: { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string }): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY) && Boolean(env.VAPID_PRIVATE_KEY);
}

export function buildPushPayload(row: { kind: string; payload: Record<string, unknown> }, siteUrl: string): string {
  const { subject } = renderNotification({ ...row, recipient_email: null }, siteUrl);
  return JSON.stringify({
    title: subject,
    body: "Open AidPal to see the details.",
    url: notificationLink(row, siteUrl),
  });
}

// The push service answers 404 or 410 when a subscription no longer exists.
export function isGoneStatus(code: number | undefined): boolean {
  return code === 404 || code === 410;
}

// Checks a subscription that the browser sent through PushSubscription.toJSON().
export function validateSubscription(raw: unknown): SubscriptionResult {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, error: "Invalid push subscription." };
  }
  const { endpoint, keys } = raw as { endpoint?: unknown; keys?: unknown };
  let url: URL | null = null;
  try {
    url = typeof endpoint === "string" ? new URL(endpoint) : null;
  } catch {
    url = null;
  }
  if (!url || url.protocol !== "https:") {
    return { ok: false, error: "Push endpoint must be an https URL." };
  }
  const { p256dh, auth } = (typeof keys === "object" && keys !== null ? keys : {}) as {
    p256dh?: unknown;
    auth?: unknown;
  };
  if (!isBase64Url(p256dh) || !isBase64Url(auth)) {
    return { ok: false, error: "Push subscription keys are missing or invalid." };
  }
  // Keeps the endpoint exactly as sent. mark_push_gone matches it byte for byte.
  return { ok: true, endpoint: endpoint as string, p256dh, auth };
}

function isBase64Url(value: unknown): value is string {
  return typeof value === "string" && BASE64URL.test(value);
}
