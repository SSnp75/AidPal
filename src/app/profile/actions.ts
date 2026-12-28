"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { claimSignUpHandle } from "@/lib/handle";
import {
  validateDisplayName,
  validateBio,
  validateAvatarUrl,
  validateCountryCode,
  validateHandle,
  normalizeHandle,
} from "@/lib/validation";
import type { ActionResult } from "@/app/auth/actions";
import {
  suggestCityNames,
  validatePrivacySettings,
} from "@/lib/privacy-settings";

/**
 * Idempotent profile creation — called at login-time (signIn / callback).
 * Inserts with a fallback display_name derived from the email; does nothing
 * if the row already exists.
 */
export async function ensureProfile(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Not authenticated");

  const fallbackName =
    (user.email?.split("@")[0] ?? "").slice(0, 60) || "New user";

  const { error } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      display_name: fallbackName,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );

  if (error) {
    console.error("[ensureProfile]", error.message);
    throw error;
  }

  try {
    return await claimSignUpHandle(supabase, user);
  } catch (e) {
    console.error("[ensureProfile] handle claim failed", e);
    return false;
  }
}

function handleSaveError(code: string | undefined): string {
  switch (code) {
    case "23505":
      return "That handle is taken. Choose another.";
    case "22023":
      return "Handle must be 3-20 characters: letters, numbers, or underscores, starting with a letter.";
    case "42501":
      return "Sign in to choose a handle.";
    case "P0002":
      return "Profile not found. Reload and try again.";
    default:
      return "Could not save your handle. Try again.";
  }
}

export async function setMyHandle(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }

  const rawHandle = formData.get("handle");
  const handleResult = validateHandle(rawHandle);
  if (!handleResult.ok) {
    return {
      ok: false,
      error: "Please fix the errors below.",
      fieldErrors: { handle: handleResult.error },
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_my_handle", {
    _handle: normalizeHandle(rawHandle as string),
  });

  if (error) {
    console.error("[setMyHandle]", error.message);
    return { ok: false, error: handleSaveError(error.code) };
  }

  revalidatePath("/profile");
  revalidatePath("/profile/edit");
  return { ok: true };
}

export async function upsertProfile(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const rawName = formData.get("displayName");
  const rawBio = formData.get("bio");
  const rawAvatar = formData.get("avatarUrl");

  const fieldErrors: Record<string, string> = {};
  const nameRes = validateDisplayName(rawName);
  if (!nameRes.ok) fieldErrors.displayName = nameRes.error;
  const bioRes = validateBio(rawBio);
  if (!bioRes.ok) fieldErrors.bio = bioRes.error;
  const avatarRes = validateAvatarUrl(rawAvatar);
  if (!avatarRes.ok) fieldErrors.avatarUrl = avatarRes.error;

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: "Please fix the errors below.", fieldErrors };
  }

  const { error } = await supabase
    .from("profiles")
    .upsert({
      id: user.id,
      display_name: (rawName as string).trim(),
      bio: rawBio ? (rawBio as string).trim() || null : null,
      avatar_url: rawAvatar ? (rawAvatar as string).trim() || null : null,
      updated_at: new Date().toISOString(),
    });

  if (error) {
    console.error("[upsertProfile]", error.message);
    return { ok: false, error: "Could not save profile. Try again." };
  }

  revalidatePath("/profile");
  revalidatePath("/profile/edit");
  return { ok: true };
}

function privacySaveError(code: string | undefined): string {
  switch (code) {
    case "42501":
      return "Sign in to save your location and interests.";
    case "P0002":
      return "Profile not found. Reload and try again.";
    case "22023":
      return "Check your country, city, and topics, then try again.";
    default:
      return "Could not save. Try again.";
  }
}

export async function saveLocationInterests(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const result = validatePrivacySettings({
    country: formData.get("country"),
    city: formData.get("city"),
    interests: formData.getAll("interests"),
  });
  if (!result.ok) {
    return { ok: false, error: "Please fix the errors below.", fieldErrors: result.fieldErrors };
  }

  const { error } = await supabase.rpc("set_my_privacy_settings", {
    _country: result.value.country,
    _city: result.value.city,
    _interests: result.value.interests,
  });

  if (error) {
    console.error("[saveLocationInterests]", error.message);
    return { ok: false, error: privacySaveError(error.code) };
  }

  revalidatePath("/profile");
  return { ok: true };
}

/**
 * City suggestions for the location form. Returns names only, from public groups and
 * the seeded places. Returns an empty list when the caller is signed out.
 */
export async function suggestCities(country: string | null, query: string): Promise<string[]> {
  if (!isSupabaseConfigured()) return [];
  if (typeof query !== "string") return [];

  const countryResult = validateCountryCode(country);
  if (!countryResult.ok) return [];

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  return suggestCityNames(supabase, { countryCode: countryResult.value, query });
}

export async function clearLocationInterests(): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { error } = await supabase.rpc("set_my_privacy_settings", {
    _country: null,
    _city: null,
    _interests: [],
  });

  if (error) {
    console.error("[clearLocationInterests]", error.message);
    return { ok: false, error: privacySaveError(error.code) };
  }

  revalidatePath("/profile");
  return { ok: true };
}
