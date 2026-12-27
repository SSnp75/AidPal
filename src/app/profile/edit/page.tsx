import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import type { Profile } from "@/types/db";
import { PROFILE_PAGE_SELECT } from "@/lib/privacy-settings";
import ProfileEditForm from "./ProfileEditForm";
import ChooseHandleForm from "../ChooseHandleForm";

export default async function ProfileEditPage({
  searchParams,
}: {
  searchParams: Promise<{ handle?: string }>;
}) {
  const { handle: handleFlag } = await searchParams;
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <SupabaseNotConfigured />
      </div>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select(PROFILE_PAGE_SELECT)
    .eq("id", user.id)
    .single<Profile>();

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <ProfileEditForm
        initial={{
          displayName: profile?.display_name ?? "",
          bio: profile?.bio ?? "",
          avatarUrl: profile?.avatar_url ?? "",
        }}
      />
      <div className="mx-auto mt-10 max-w-md">
        <ChooseHandleForm
          initialHandle={profile?.handle ?? null}
          handleTaken={handleFlag === "taken"}
        />
      </div>
    </div>
  );
}
