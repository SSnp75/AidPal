import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import type { Profile } from "@/types/db";
import {
  PROFILE_PAGE_SELECT,
  type Country,
  type GroupCategory,
  type NearbyItem,
} from "@/lib/privacy-settings";
import ProfileEditForm from "./ProfileEditForm";
import ChooseHandleForm from "../ChooseHandleForm";
import LocationInterestsSection from "../LocationInterestsSection";

const SECTION_CLASS = "rounded-xl border border-border bg-card p-6";

type PrivacySettingsRow = {
  location_country: string | null;
  location_city: string | null;
  interests: string[];
};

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
      <div className="mx-auto max-w-lg space-y-6">
        <h1 className="text-2xl font-bold text-text-primary">Edit Profile</h1>
        <ProfileEditForm
          initial={{
            displayName: profile?.display_name ?? "",
            bio: profile?.bio ?? "",
            avatarUrl: profile?.avatar_url ?? "",
          }}
        />
        <section aria-labelledby="handle-heading" className={SECTION_CLASS}>
          <h2 id="handle-heading" className="text-lg font-semibold text-text-primary">
            Your @handle
          </h2>
          <div className="mt-4">
            <ChooseHandleForm
              initialHandle={profile?.handle ?? null}
              handleTaken={handleFlag === "taken"}
            />
          </div>
        </section>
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
  );
}
