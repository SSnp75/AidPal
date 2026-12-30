"use server";

import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  validateEmail,
  validatePassword,
  validateDisplayName,
  validateHandle,
  normalizeHandle,
  safeNextPath,
} from "@/lib/validation";
import { ensureProfile } from "@/app/profile/actions";
import { RESET_REQUEST_NOTICE } from "@/lib/auth-recovery";
import { isTurnstileEnabled, verifyTurnstile } from "@/lib/turnstile";

export type ActionResult =
  | { ok: true; notice?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export async function signUp(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }

  const turnstileEnv = {
    TURNSTILE_SITE_KEY: process.env.TURNSTILE_SITE_KEY,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
  };
  if (isTurnstileEnabled(turnstileEnv)) {
    const token = formData.get("cf-turnstile-response");
    const passed = await verifyTurnstile({
      token: typeof token === "string" ? token : "",
      secret: process.env.TURNSTILE_SECRET_KEY as string,
    });
    if (!passed) {
      return {
        ok: false,
        error: "Please complete the security check and try again.",
      };
    }
  }

  const rawEmail = formData.get("email");
  const rawPassword = formData.get("password");
  const rawName = formData.get("displayName");
  const rawHandle = formData.get("handle");

  const fieldErrors: Record<string, string> = {};
  const emailResult = validateEmail(rawEmail);
  if (!emailResult.ok) fieldErrors.email = emailResult.error;
  const passResult = validatePassword(rawPassword);
  if (!passResult.ok) fieldErrors.password = passResult.error;
  const nameResult = validateDisplayName(rawName);
  if (!nameResult.ok) fieldErrors.displayName = nameResult.error;
  const handleResult = validateHandle(rawHandle);
  if (!handleResult.ok) fieldErrors.handle = handleResult.error;

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: "Please fix the errors below.", fieldErrors };
  }

  const email = (rawEmail as string).trim().toLowerCase();
  const password = rawPassword as string;
  const handle = normalizeHandle(rawHandle as string);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${getOrigin()}/auth/callback`,
      data: { handle },
    },
  });

  if (error) {
    console.error("[signUp]", error.message);
    return { ok: false, error: "Could not create your account. Try again." };
  }

  // Branch: does the project require email confirmation?
  if (data.session) {
    // Confirmation disabled — session exists immediately
    let handleTaken = false;
    try {
      handleTaken = await ensureProfile();
    } catch (e) {
      console.error("[signUp] ensureProfile failed", e);
    }
    redirect(handleTaken ? "/profile/edit?handle=taken" : "/profile/edit");
  }

  // Confirmation required — no session yet
  return { ok: true };
}

export async function signIn(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }

  const rawEmail = formData.get("email");
  const rawPassword = formData.get("password");
  const next = formData.get("next");

  if (
    typeof rawEmail !== "string" ||
    !rawEmail.trim() ||
    typeof rawPassword !== "string" ||
    !rawPassword
  ) {
    return { ok: false, error: "Invalid email or password." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: rawEmail.trim().toLowerCase(),
    password: rawPassword,
  });

  if (error) {
    console.error("[signIn]", error.message);
    return { ok: false, error: "Invalid email or password." };
  }

  try {
    await ensureProfile();
  } catch (e) {
    console.error("[signIn] ensureProfile failed", e);
  }

  redirect(safeNextPath(typeof next === "string" ? next : null));
}

export async function signOut(): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }

  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function requestPasswordReset(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }

  const rawEmail = formData.get("email");
  const emailResult = validateEmail(rawEmail);
  if (!emailResult.ok) return { ok: false, error: emailResult.error };

  const email = (rawEmail as string).trim().toLowerCase();
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${getOrigin()}/auth/callback`,
  });
  // Same notice whether or not the account exists, so errors are logged only.
  if (error) console.error("[requestPasswordReset]", error.message);
  return { ok: true, notice: RESET_REQUEST_NOTICE };
}

export async function updatePassword(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }

  const rawPassword = formData.get("password");
  const rawConfirm = formData.get("confirmPassword");
  const passResult = validatePassword(rawPassword);
  if (!passResult.ok) return { ok: false, error: passResult.error };
  if (rawPassword !== rawConfirm) {
    return { ok: false, error: "Passwords do not match." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      ok: false,
      error: "This reset link has expired or was already used. Request a new one.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: rawPassword as string,
  });
  if (error) {
    console.error("[updatePassword]", error.message);
    return { ok: false, error: "Could not update your password. Try again." };
  }
  redirect("/profile");
}

function getOrigin(): string {
  // In server actions we don't have a clean request origin.
  // Fall back to localhost for dev; in prod this is set via env.
  if (typeof window !== "undefined") return window.location.origin;
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}
