import { beforeEach, describe, it, expect, vi } from "vitest";
import {
  RESET_REQUEST_NOTICE,
  recoveryRedirectPath,
} from "@/lib/auth-recovery";
import { requestPasswordReset, updatePassword } from "@/app/auth/actions";
import { createClient } from "@/lib/supabase/server";

vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/app/profile/actions", () => ({ ensureProfile: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

const resetPasswordForEmail = vi.fn();
const getUser = vi.fn();
const updateUser = vi.fn();

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createClient).mockResolvedValue({
    auth: { resetPasswordForEmail, getUser, updateUser },
  } as never);
  resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  updateUser.mockResolvedValue({ data: {}, error: null });
});

describe("recoveryRedirectPath", () => {
  it("sends recovery links to /reset-password", () => {
    expect(recoveryRedirectPath("recovery")).toBe("/reset-password");
  });

  it("sends every other type to /auth/verified", () => {
    expect(recoveryRedirectPath("signup")).toBe("/auth/verified");
    expect(recoveryRedirectPath("email_change")).toBe("/auth/verified");
    expect(recoveryRedirectPath("email")).toBe("/auth/verified");
    expect(recoveryRedirectPath(null)).toBe("/auth/verified");
  });
});

describe("requestPasswordReset", () => {
  it("returns the same notice for a known and an unknown email", async () => {
    const known = await requestPasswordReset(null, form({ email: "a@example.com" }));

    resetPasswordForEmail.mockResolvedValue({
      data: {},
      error: { message: "User not found" },
    });
    const unknown = await requestPasswordReset(null, form({ email: "b@example.com" }));

    expect(known).toEqual({ ok: true, notice: RESET_REQUEST_NOTICE });
    expect(unknown).toEqual({ ok: true, notice: RESET_REQUEST_NOTICE });
  });

  it("uses the callback route as the redirect target", async () => {
    await requestPasswordReset(null, form({ email: " A@Example.com " }));
    expect(resetPasswordForEmail).toHaveBeenCalledWith(
      "a@example.com",
      expect.objectContaining({ redirectTo: expect.stringMatching(/\/auth\/callback$/) })
    );
  });

  it("rejects an invalid email without calling Supabase", async () => {
    const result = await requestPasswordReset(null, form({ email: "not-an-email" }));
    expect(result).toEqual({ ok: false, error: "Enter a valid email." });
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe("updatePassword", () => {
  it("refuses a mismatched confirmation", async () => {
    const result = await updatePassword(
      null,
      form({ password: "correct-horse", confirmPassword: "correct-hors" })
    );
    expect(result).toEqual({ ok: false, error: "Passwords do not match." });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("refuses a weak password through validatePassword", async () => {
    const result = await updatePassword(
      null,
      form({ password: "short", confirmPassword: "short" })
    );
    expect(result).toEqual({
      ok: false,
      error: "Password must be at least 8 characters (max 72 bytes).",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("reports an expired link when there is no session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const result = await updatePassword(
      null,
      form({ password: "correct-horse", confirmPassword: "correct-horse" })
    );
    expect(result).toEqual({
      ok: false,
      error: "This reset link has expired or was already used. Request a new one.",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("updates the password and redirects to /profile on success", async () => {
    await expect(
      updatePassword(
        null,
        form({ password: "correct-horse", confirmPassword: "correct-horse" })
      )
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(updateUser).toHaveBeenCalledWith({ password: "correct-horse" });
  });
});
