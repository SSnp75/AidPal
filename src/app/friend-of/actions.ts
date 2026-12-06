"use server";

import { revalidatePath } from "next/cache";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { isUUID } from "@/lib/validation";

export type PledgeResult = { ok: true } | { ok: false; error: string };

/* ── pledgeToPlace ──
 * Self-scoped insert. RLS (friend_of_pledges_insert) requires user_id to be
 * the caller. A repeat pledge to the same place is a no-op. */
export async function pledgeToPlace(placeId: string): Promise<PledgeResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }
  if (!isUUID(placeId)) {
    return { ok: false, error: "Choose a place from the list." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Sign in to pledge to a place." };
  }

  const { error } = await supabase.from("friend_of_pledges").upsert(
    { user_id: user.id, place_id: placeId },
    { onConflict: "user_id,place_id", ignoreDuplicates: true }
  );
  if (error) {
    console.error("[pledgeToPlace]", error.message);
    if (error.code === "23503") {
      return { ok: false, error: "Choose a place from the list." };
    }
    if (error.code === "42501") {
      return { ok: false, error: "Not allowed." };
    }
    return { ok: false, error: "Could not save your pledge. Try again." };
  }

  revalidatePath("/friend-of");
  return { ok: true };
}

/* ── withdrawPledge ──
 * Deletes the caller's own pledge to one place. */
export async function withdrawPledge(placeId: string): Promise<PledgeResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured. See README.md." };
  }
  if (!isUUID(placeId)) {
    return { ok: false, error: "Not found or not allowed." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Sign in to withdraw a pledge." };
  }

  const { error } = await supabase
    .from("friend_of_pledges")
    .delete()
    .eq("user_id", user.id)
    .eq("place_id", placeId);
  if (error) {
    console.error("[withdrawPledge]", error.message);
    return { ok: false, error: "Could not withdraw your pledge. Try again." };
  }

  revalidatePath("/friend-of");
  return { ok: true };
}
