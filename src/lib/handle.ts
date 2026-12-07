import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * Moves a handle chosen at sign-up from auth user metadata onto the profile.
 * set_my_handle runs as the user, so it only writes that user's own row.
 * A taken handle (SQLSTATE 23505) is logged and the metadata is cleared: the profile
 * keeps a null handle and the profile page asks for one. Any other failure is logged
 * and the metadata is kept, so the next sign-in or callback can retry the claim.
 * Returns true when the handle was taken, so the caller can tell the user on the next page.
 */
export async function claimSignUpHandle(supabase: SupabaseClient, user: User): Promise<boolean> {
  const raw = user.user_metadata?.handle;
  if (typeof raw !== "string" || raw.trim().length === 0) return false;
  let handleTaken = false;
  const { data: profile } = await supabase
    .from("profiles")
    .select("handle")
    .eq("id", user.id)
    .maybeSingle<{ handle: string | null }>();
  if (!profile?.handle) {
    const { error } = await supabase.rpc("set_my_handle", { _handle: raw });
    if (error) {
      console.error("[claimSignUpHandle]", error.message);
      if (error.code !== "23505") return false;
      handleTaken = true;
    }
  }

  const { error } = await supabase.auth.updateUser({ data: { handle: null } });
  if (error) console.error("[claimSignUpHandle] clear metadata", error.message);
  return handleTaken;
}
