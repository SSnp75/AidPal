import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * Moves a handle chosen at sign-up from auth user metadata onto the profile.
 * set_my_handle runs as the user, so it only writes that user's own row.
 * A taken or invalid handle is logged, not thrown: the profile keeps a null
 * handle and the profile page asks for one. The metadata is cleared either way.
 * Returns true when the handle was taken (SQLSTATE 23505), so the caller can
 * tell the user on the next page.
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
      handleTaken = error.code === "23505";
    }
  }

  const { error } = await supabase.auth.updateUser({ data: { handle: null } });
  if (error) console.error("[claimSignUpHandle] clear metadata", error.message);
  return handleTaken;
}
