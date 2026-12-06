import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import Link from "next/link";
import type { Profile } from "@/types/db";
import ChooseHandleForm from "./ChooseHandleForm";

export default async function ProfilePage() {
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
    .select("*")
    .eq("id", user.id)
    .single<Profile>();

  if (!profile) redirect("/profile/edit");

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mx-auto max-w-lg">
        <h1 className="text-2xl font-bold text-text-primary mb-6">Your Profile</h1>

        <div className="rounded-xl border border-border bg-card p-6 space-y-4">
          {profile.avatar_url && (
            <img
              src={profile.avatar_url}
              alt={`${profile.display_name}'s avatar`}
              className="w-20 h-20 rounded-full object-cover border border-border"
            />
          )}

          <div>
            <span className="block text-xs text-text-secondary">Display name</span>
            <span className="text-lg text-text-primary">{profile.display_name}</span>
            {profile.handle && (
              <p className="text-sm text-text-secondary">@{profile.handle}</p>
            )}
          </div>

          {profile.bio && (
            <div>
              <span className="block text-xs text-text-secondary">Bio</span>
              <p className="text-text-primary">{profile.bio}</p>
            </div>
          )}

          <Link
            href="/profile/edit"
            className="inline-block rounded-full bg-accent px-4 py-2 text-sm text-white font-medium hover:bg-accent-light transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            Edit Profile
          </Link>
        </div>

        {!profile.handle && (
          <section className="mt-6 rounded-xl border border-border bg-card p-6">
            <h2 className="text-lg font-semibold text-text-primary">Choose your @handle</h2>
            <p className="mt-1 text-sm text-text-secondary">
              Until you choose one, people see your display name.
            </p>
            <div className="mt-4">
              <ChooseHandleForm initialHandle={null} />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
