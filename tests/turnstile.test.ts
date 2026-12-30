import { describe, it, expect, vi } from "vitest";
import { isTurnstileEnabled, verifyTurnstile } from "@/lib/turnstile";

describe("isTurnstileEnabled", () => {
  it("is false when neither key is set", () => {
    expect(isTurnstileEnabled({})).toBe(false);
  });

  it("is false when only the site key is set", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(isTurnstileEnabled({ TURNSTILE_SITE_KEY: "site" })).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("is false when only the secret key is set", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(isTurnstileEnabled({ TURNSTILE_SECRET_KEY: "secret" })).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("is false when a key is an empty string", () => {
    expect(
      isTurnstileEnabled({ TURNSTILE_SITE_KEY: "", TURNSTILE_SECRET_KEY: "s" })
    ).toBe(false);
  });

  it("is true when both keys are set", () => {
    expect(
      isTurnstileEnabled({ TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "s" })
    ).toBe(true);
  });
});

describe("verifyTurnstile", () => {
  it("returns false without calling fetch for an empty token", async () => {
    const fetchSpy = vi.fn();
    const ok = await verifyTurnstile({
      token: "",
      secret: "s",
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("posts form-encoded fields to siteverify and returns true on success", async () => {
    const fetchSpy = vi.fn(
      async () => new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    const ok = await verifyTurnstile({
      token: "tok",
      secret: "sec",
      remoteIp: "1.2.3.4",
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(ok).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "Content-Type": "application/x-www-form-urlencoded",
    });
    const sent = new URLSearchParams(init.body as string);
    expect(sent.get("secret")).toBe("sec");
    expect(sent.get("response")).toBe("tok");
    expect(sent.get("remoteip")).toBe("1.2.3.4");
  });

  it("omits remoteip when none is given", async () => {
    const fetchSpy = vi.fn(
      async () => new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    await verifyTurnstile({
      token: "tok",
      secret: "sec",
      remoteIp: null,
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    const [, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URLSearchParams(init.body as string).has("remoteip")).toBe(false);
  });

  it("returns false when siteverify reports success false", async () => {
    const fetchSpy = vi.fn(
      async () =>
        new Response(JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }), {
          status: 200,
        })
    );
    const ok = await verifyTurnstile({
      token: "tok",
      secret: "sec",
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(ok).toBe(false);
  });

  it("returns false when the request throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = vi.fn(async () => {
      throw new Error("network down");
    });
    const ok = await verifyTurnstile({
      token: "tok",
      secret: "sec",
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(ok).toBe(false);
    err.mockRestore();
  });

  it("returns false when the response body is not JSON", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = vi.fn(async () => new Response("<html>", { status: 500 }));
    const ok = await verifyTurnstile({
      token: "tok",
      secret: "sec",
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(ok).toBe(false);
    err.mockRestore();
  });
});
