"use server";

import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  isUUID,
  isReportReason,
  isReportTargetType,
  validateReportDetails,
} from "@/lib/validation";
import { rateLimitMessage } from "@/lib/rate-limit";
import type { ActionResult } from "@/app/auth/actions";

export async function reportContent({
  targetType,
  targetId,
  reason,
  details,
}: {
  targetType: string;
  targetId: string;
  reason: string;
  details: string;
}): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }
  if (!isReportTargetType(targetType) || !isUUID(targetId)) {
    return { ok: false, error: "Not found or not allowed." };
  }
  if (!isReportReason(reason)) {
    return { ok: false, error: "Choose a reason for your report." };
  }
  const detailsCheck = validateReportDetails(details);
  if (!detailsCheck.ok) return detailsCheck;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to report content." };

  const trimmed = details.trim();
  const { error } = await supabase.from("reports").insert({
    reporter_id: user.id,
    target_type: targetType,
    target_id: targetId,
    reason,
    details: trimmed === "" ? null : trimmed,
  });
  if (error) {
    console.error("[reportContent]", error.message);
    const limited = rateLimitMessage(error.code);
    if (limited) return { ok: false, error: limited };
    if (error.code === "23505") return { ok: false, error: "You already reported this." };
    if (error.code === "42501") return { ok: false, error: "You cannot report this." };
    return { ok: false, error: "Something went wrong. Try again." };
  }

  return { ok: true };
}
