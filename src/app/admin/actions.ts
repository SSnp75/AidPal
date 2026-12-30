"use server";

import { revalidatePath } from "next/cache";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { isUUID, isReportTargetType } from "@/lib/validation";
import { isAppealDecision } from "@/lib/appeals";
import type { ActionResult } from "@/app/auth/actions";

const REVIEW_ACTIONS = ["suspend", "restore", "dismiss"] as const;
type ReviewAction = (typeof REVIEW_ACTIONS)[number];

function isReviewAction(raw: unknown): raw is ReviewAction {
  return typeof raw === "string" && (REVIEW_ACTIONS as readonly string[]).includes(raw);
}

/**
 * Remove (suspend), restore, or dismiss a reported item. Platform admins only.
 * The admin_review_target RPC enforces the same check (42501) as is_platform_admin.
 */
export async function reviewReport({
  targetType,
  targetId,
  action,
}: {
  targetType: string;
  targetId: string;
  action: string;
}): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }
  if (!isReportTargetType(targetType) || !isUUID(targetId) || !isReviewAction(action)) {
    return { ok: false, error: "Invalid request." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to review reports." };

  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (!isAdmin) return { ok: false, error: "Only platform admins can review reports." };

  const { error } = await supabase.rpc("admin_review_target", {
    _target_type: targetType,
    _target_id: targetId,
    _action: action,
  });
  if (error) {
    console.error("[reviewReport]", error.message);
    if (error.code === "42501") return { ok: false, error: "Only platform admins can review reports." };
    if (error.code === "22023") return { ok: false, error: "Invalid request." };
    if (error.code === "P0002") return { ok: false, error: "That item no longer exists." };
    return { ok: false, error: "Something went wrong. Try again." };
  }

  revalidatePath("/admin/reports");
  return { ok: true };
}

/**
 * Accept (restore the item) or deny (keep it suspended) an open content appeal. Platform admins only.
 * The decide_appeal RPC enforces the same check (42501) and calls admin_review_target for the item.
 */
export async function decideAppeal({
  appealId,
  decision,
}: {
  appealId: string;
  decision: string;
}): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }
  if (!isUUID(appealId) || !isAppealDecision(decision)) {
    return { ok: false, error: "Invalid request." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to review appeals." };

  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (!isAdmin) return { ok: false, error: "Only platform admins can review appeals." };

  const { error } = await supabase.rpc("decide_appeal", {
    _appeal: appealId,
    _decision: decision,
  });
  if (error) {
    console.error("[decideAppeal]", error.message);
    if (error.code === "42501") return { ok: false, error: "Only platform admins can review appeals." };
    if (error.code === "22023") return { ok: false, error: "This appeal is no longer open." };
    if (error.code === "P0002") return { ok: false, error: "That appeal no longer exists." };
    return { ok: false, error: "Something went wrong. Try again." };
  }

  revalidatePath("/admin/reports");
  return { ok: true };
}
