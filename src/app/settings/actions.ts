"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { validateDisplayName, validateEmail } from "@/lib/validation";
import { validateSubscription } from "@/lib/push";
import { isDeleteConfirmation } from "@/lib/account";
import { validateAppealReason } from "@/lib/appeals";
import { isReportTargetType, isUUID } from "@/lib/validation";
import type { ActionResult } from "@/app/auth/actions";

const NOT_CONFIGURED = "Supabase is not configured. See README.md.";

export async function updateDisplayName(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED };
  }

  const raw = formData.get("displayName");
  const result = validateDisplayName(raw);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  const display_name = (raw as string).trim();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Sign in to change your settings." };
  }

  // Updates only display_name. upsertProfile would also write bio and avatar.
  const { error } = await supabase
    .from("profiles")
    .update({ display_name })
    .eq("id", user.id);
  if (error) {
    console.error("[updateDisplayName]", error.message);
    return {
      ok: false,
      error:
        error.code === "42501"
          ? "Sign in again to change your display name."
          : "Could not save your display name. Try again.",
    };
  }

  revalidatePath("/", "layout");
  return { ok: true, notice: "Display name updated." };
}

export async function updateEmail(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED };
  }

  const raw = formData.get("email");
  const result = validateEmail(raw);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  const email = (raw as string).trim().toLowerCase();

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ email });
  if (error) {
    console.error("[updateEmail]", error.message);
    return { ok: false, error: "Could not change your email. Try again." };
  }

  return {
    ok: true,
    notice:
      "We sent a confirmation link to the new address. The change takes effect after you confirm it.",
  };
}

export async function deleteMyAccount(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED };
  }
  if (!isDeleteConfirmation(formData.get("confirm"))) {
    return { ok: false, error: "Type DELETE to confirm." };
  }

  const supabase = await createClient();

  const { data: files, error: listError } = await supabase.rpc("my_storage_paths");
  if (listError) {
    console.error("[deleteMyAccount] list files", listError.message);
    return {
      ok: false,
      error:
        listError.code === "42501"
          ? "Sign in again to delete your account."
          : "Could not remove your uploaded files. Your account was not deleted. Try again.",
    };
  }

  // Storage files go first. If a removal fails, the account and its rows stay as they were.
  const pathsByBucket = new Map<string, string[]>();
  for (const row of (files ?? []) as { bucket: string; path: string }[]) {
    const paths = pathsByBucket.get(row.bucket) ?? [];
    paths.push(row.path);
    pathsByBucket.set(row.bucket, paths);
  }
  for (const [bucket, paths] of pathsByBucket) {
    const storage = supabase.storage.from(bucket);
    // A file already gone from an earlier attempt counts as deleted. Only files that still exist can be short.
    const existingPaths: string[] = [];
    for (const path of paths) {
      const { data: exists, error: existsError } = await storage.exists(path);
      if (existsError) {
        console.error("[deleteMyAccount] check file", bucket, existsError.message);
        return {
          ok: false,
          error: "Could not remove your uploaded files. Your account was not deleted. Try again.",
        };
      }
      if (exists) existingPaths.push(path);
    }
    const { data: removed, error } = await storage.remove(paths);
    if (error) {
      console.error("[deleteMyAccount] remove files", bucket, error.message);
      return {
        ok: false,
        error: "Could not remove your uploaded files. Your account was not deleted. Try again.",
      };
    }
    // Storage returns only the objects it removed. Fewer than the existing ones means some were not deleted.
    if ((removed?.length ?? 0) < existingPaths.length) {
      console.error(
        "[deleteMyAccount] files not removed",
        bucket,
        `existing=${existingPaths.length} removed=${removed?.length ?? 0}`
      );
      return {
        ok: false,
        error: "Could not remove your uploaded files. Your account was not deleted. Try again.",
      };
    }
  }

  const { error } = await supabase.rpc("delete_my_account");
  if (error) {
    console.error("[deleteMyAccount]", error.message);
    return {
      ok: false,
      error:
        error.code === "42501"
          ? "Sign in again to delete your account."
          : "Could not delete your account. Try again.",
    };
  }

  await supabase.auth.signOut();
  redirect("/");
}

export async function savePushSubscription(raw: unknown): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED };
  }
  const result = validateSubscription(raw);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Sign in to change your settings." };
  }
  // The table has no update policy, so an existing endpoint is skipped rather than updated.
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: result.endpoint,
      p256dh: result.p256dh,
      auth_key: result.auth,
    },
    { onConflict: "endpoint", ignoreDuplicates: true }
  );
  if (error) {
    console.error("[savePushSubscription]", error.message);
    return { ok: false, error: "Could not turn on push notifications. Try again." };
  }
  return { ok: true, notice: "Push notifications are on." };
}

export async function removePushSubscription(endpoint: string): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED };
  }
  if (typeof endpoint !== "string" || endpoint === "") {
    return { ok: false, error: "Missing push endpoint." };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Sign in to change your settings." };
  }
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) {
    console.error("[removePushSubscription]", error.message);
    return { ok: false, error: "Could not turn off push notifications. Try again." };
  }
  return { ok: true, notice: "Push notifications are off." };
}

export async function submitAppeal(
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED };
  }
  const targetType = formData.get("targetType");
  const targetId = formData.get("targetId");
  if (!isReportTargetType(targetType) || typeof targetId !== "string" || !isUUID(targetId)) {
    return { ok: false, error: "Invalid request." };
  }
  const reason = validateAppealReason(formData.get("reason"));
  if (!reason.ok) {
    return { ok: false, error: reason.error };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Sign in to appeal." };
  }

  const { error } = await supabase.rpc("submit_appeal", {
    _target_type: targetType,
    _target_id: targetId,
    _reason: reason.value,
  });
  if (error) {
    console.error("[submitAppeal]", error.message);
    if (error.code === "23505") return { ok: false, error: "You already appealed this item." };
    if (error.code === "42501") return { ok: false, error: "This item cannot be appealed." };
    if (error.code === "22023") return { ok: false, error: "Invalid request." };
    return { ok: false, error: "Could not send your appeal. Try again." };
  }

  revalidatePath("/settings");
  return { ok: true, notice: "Appeal sent. A platform admin will review it." };
}
