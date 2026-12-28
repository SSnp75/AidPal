import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import Link from "next/link";
import type { Profile } from "@/types/db";
import {
  PROFILE_PAGE_SELECT,
  type Country,
  type GroupCategory,
  type NearbyItem,
} from "@/lib/privacy-settings";
import ChooseHandleForm from "./ChooseHandleForm";
import LocationInterestsSection from "./LocationInterestsSection";

type PrivacySettingsRow = {
  location_country: string | null;
  location_city: string | null;
  interests: string[];
};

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
    .select(PROFILE_PAGE_SELECT)
    .eq("id", user.id)
    .single<Profile>();

  if (!profile) redirect("/profile/edit");

  const { data: privacyRows } = await supabase.rpc("get_my_privacy_settings");
  const privacy: PrivacySettingsRow =
    (privacyRows as PrivacySettingsRow[] | null)?.[0] ?? {
      location_country: null,
      location_city: null,
      interests: [],
    };

  const [{ data: countries }, { data: categories }] = await Promise.all([
    supabase.from("countries").select("code,name,flag").order("name").returns<Country[]>(),
    supabase.from("group_categories").select("slug,label").order("label").returns<GroupCategory[]>(),
  ]);

  const nearby: NearbyItem[] = privacy.location_country
    ? ((await supabase.rpc("events_near_me")).data as NearbyItem[] | null) ?? []
    : [];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mx-auto max-w-lg">
        <h1 className="text-2xl font-bold text-teal-400 mb-6">Your Profile</h1>

        <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-6 space-y-4">
          {profile.avatar_url && (
            <img
              src={profile.avatar_url}
              alt={`${profile.display_name}'s avatar`}
              className="w-20 h-20 rounded-full object-cover border border-gray-700"
            />
          )}

          <div>
            <span className="block text-xs text-gray-500">Display name</span>
            <span className="text-lg text-white">{profile.display_name}</span>
          </div>

          {profile.bio && (
            <div>
              <span className="block text-xs text-gray-500">Bio</span>
              <p className="text-gray-300">{profile.bio}</p>
            </div>
          )}

          <Link
            href="/profile/edit"
            className="inline-block rounded bg-teal-600 px-4 py-2 text-sm text-white hover:bg-teal-500 transition-colors"
          >
            Edit Profile
          </Link>
        </div>

        {profile.handle && (
          <p className="mt-4 text-sm text-text-secondary">@{profile.handle}</p>
        )}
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
        <div className="mt-6">
          <LocationInterestsSection
            country={privacy.location_country}
            city={privacy.location_city}
            interests={privacy.interests ?? []}
            countries={countries ?? []}
            categories={categories ?? []}
            nearby={nearby}
          />
        </div>
      </div>
    </div>
  );
}
