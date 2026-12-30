import { describe, it, expect } from "vitest";
import { buildPushPayload, isGoneStatus, isPushEnabled, validateSubscription } from "@/lib/push";

const SITE = "https://aidpal.example.test/";
const KEY = "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";

describe("isPushEnabled", () => {
  it("is false when only the public key is set", () => {
    expect(isPushEnabled({ VAPID_PUBLIC_KEY: KEY })).toBe(false);
  });

  it("is false when either key is empty", () => {
    expect(isPushEnabled({ VAPID_PUBLIC_KEY: "", VAPID_PRIVATE_KEY: "secret" })).toBe(false);
    expect(isPushEnabled({ VAPID_PUBLIC_KEY: KEY, VAPID_PRIVATE_KEY: "" })).toBe(false);
  });

  it("is true when both keys are set", () => {
    expect(isPushEnabled({ VAPID_PUBLIC_KEY: KEY, VAPID_PRIVATE_KEY: "secret" })).toBe(true);
  });
});

describe("isGoneStatus", () => {
  it("is true for 404 and 410 only", () => {
    expect(isGoneStatus(404)).toBe(true);
    expect(isGoneStatus(410)).toBe(true);
    expect(isGoneStatus(400)).toBe(false);
    expect(isGoneStatus(429)).toBe(false);
    expect(isGoneStatus(500)).toBe(false);
    expect(isGoneStatus(undefined)).toBe(false);
  });
});

describe("validateSubscription", () => {
  const valid = {
    endpoint: "https://push.example.test/send/abc123",
    keys: { p256dh: "BPublicKey_-1", auth: "authSecret-2" },
  };

  it("accepts an https endpoint with base64url keys and keeps the endpoint as sent", () => {
    expect(validateSubscription(valid)).toEqual({
      ok: true,
      endpoint: "https://push.example.test/send/abc123",
      p256dh: "BPublicKey_-1",
      auth: "authSecret-2",
    });
  });

  it("rejects an http endpoint", () => {
    const result = validateSubscription({ ...valid, endpoint: "http://push.example.test/send/abc123" });
    expect(result.ok).toBe(false);
  });

  it("rejects a value that is not a URL", () => {
    expect(validateSubscription({ ...valid, endpoint: "not a url" }).ok).toBe(false);
    expect(validateSubscription({ ...valid, endpoint: 42 }).ok).toBe(false);
  });

  it("rejects empty keys", () => {
    expect(validateSubscription({ ...valid, keys: { p256dh: "", auth: "authSecret-2" } }).ok).toBe(false);
    expect(validateSubscription({ ...valid, keys: { p256dh: "BPublicKey_-1", auth: "" } }).ok).toBe(false);
  });

  it("rejects keys that are not base64url, and a missing keys object", () => {
    expect(validateSubscription({ ...valid, keys: { p256dh: "has spaces", auth: "authSecret-2" } }).ok).toBe(false);
    expect(validateSubscription({ endpoint: valid.endpoint }).ok).toBe(false);
    expect(validateSubscription(null).ok).toBe(false);
  });
});

describe("buildPushPayload", () => {
  it("builds a reply payload with a fixed title and body and a link to the group", () => {
    const text = buildPushPayload(
      { kind: "reply", payload: { group_id: "g-1", post_id: "p-1", comment_id: "c-1" } },
      SITE
    );
    expect(JSON.parse(text)).toEqual({
      title: "Someone replied to your post on AidPal",
      body: "Open AidPal to see the details.",
      url: "https://aidpal.example.test/groups/g-1",
    });
  });

  it("contains no user-written text for a reply", () => {
    const text = buildPushPayload(
      { kind: "reply", payload: { group_id: "g-1", post_id: "p-1", comment_id: "c-1", body: "Secret words" } },
      SITE
    );
    expect(text).not.toContain("Secret words");
  });

  it("links an event reminder to the event and an invite to its group", () => {
    const reminder = JSON.parse(
      buildPushPayload({ kind: "event_reminder", payload: { event_id: "e-1" } }, SITE)
    ) as { url: string };
    expect(reminder.url).toBe("https://aidpal.example.test/events/e-1");
    const invite = JSON.parse(
      buildPushPayload({ kind: "invite", payload: { group_id: "g-2", invite_id: "i-1" } }, SITE)
    ) as { url: string };
    expect(invite.url).toBe("https://aidpal.example.test/groups/g-2");
  });

  it("throws for an unknown kind", () => {
    expect(() => buildPushPayload({ kind: "unknown", payload: {} }, SITE)).toThrow("Unknown notification kind");
  });
});
