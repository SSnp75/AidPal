import { describe, it, expect, vi } from "vitest";
import { createEmailSender } from "@/lib/notifications/email";
import { renderNotification } from "@/lib/notifications/templates";

describe("createEmailSender", () => {
  it("returns null without RESEND_API_KEY, so nothing is sent", () => {
    expect(createEmailSender({ EMAIL_FROM: "AidPal <hello@example.test>" })).toBeNull();
    expect(createEmailSender({ RESEND_API_KEY: "", EMAIL_FROM: "AidPal <hello@example.test>" })).toBeNull();
  });

  it("returns null without EMAIL_FROM", () => {
    expect(createEmailSender({ RESEND_API_KEY: "re_test_key" })).toBeNull();
    expect(createEmailSender({ RESEND_API_KEY: "re_test_key", EMAIL_FROM: "" })).toBeNull();
  });

  it("posts the documented JSON body and Authorization header", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const sender = createEmailSender(
      { RESEND_API_KEY: "re_test_key", EMAIL_FROM: "AidPal <hello@example.test>" },
      fetchMock as unknown as typeof fetch
    );
    expect(sender).not.toBeNull();

    await sender!.send({ to: "member@example.test", subject: "Subject line", text: "Body text" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      Authorization: "Bearer re_test_key",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(init.body as string)).toEqual({
      from: "AidPal <hello@example.test>",
      to: ["member@example.test"],
      subject: "Subject line",
      text: "Body text",
    });
  });

  it("throws with the status code when Resend rejects the request", async () => {
    const fetchMock = vi.fn(async () => new Response("nope", { status: 422 }));
    const sender = createEmailSender(
      { RESEND_API_KEY: "re_test_key", EMAIL_FROM: "AidPal <hello@example.test>" },
      fetchMock as unknown as typeof fetch
    );
    await expect(
      sender!.send({ to: "member@example.test", subject: "S", text: "T" })
    ).rejects.toThrow("422");
  });
});

describe("renderNotification", () => {
  const siteUrl = "https://aidpal.example.test/";

  it("links an invite to its group", () => {
    const message = renderNotification(
      {
        kind: "invite",
        payload: { group_id: "0a0b0c0d-0000-4000-8000-000000000001", invite_id: "x" },
        recipient_email: "invitee@example.test",
      },
      siteUrl
    );
    expect(message.text).toContain("https://aidpal.example.test/groups/0a0b0c0d-0000-4000-8000-000000000001");
    expect(message.subject).toBe("You are invited to a group on AidPal");
  });

  it("links a reply to the group that shows the post", () => {
    const message = renderNotification(
      { kind: "reply", payload: { group_id: "g-1", post_id: "p-1", comment_id: "c-1" }, recipient_email: null },
      siteUrl
    );
    expect(message.text).toContain("https://aidpal.example.test/groups/g-1");
  });

  it("links an event reminder to the event", () => {
    const message = renderNotification(
      { kind: "event_reminder", payload: { event_id: "e-1", starts_at: "2030-01-01T00:00:00Z" }, recipient_email: null },
      siteUrl
    );
    expect(message.text).toContain("https://aidpal.example.test/events/e-1");
  });

  it("throws for an unknown kind or a missing id", () => {
    expect(() =>
      renderNotification({ kind: "push_only", payload: {}, recipient_email: null }, siteUrl)
    ).toThrow("Unknown notification kind");
    expect(() =>
      renderNotification({ kind: "invite", payload: {}, recipient_email: null }, siteUrl)
    ).toThrow("missing an id");
  });
});
