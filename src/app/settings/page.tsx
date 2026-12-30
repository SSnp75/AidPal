import Link from "next/link";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import DisplayNameForm from "./DisplayNameForm";
import PushToggle from "./PushToggle";
import { isPushEnabled } from "@/lib/push";
import EmailForm from "./EmailForm";
import DeleteAccountForm from "./DeleteAccountForm";
import AppealsSection, { type AppealableItem } from "./AppealsSection";

export default async function SettingsPage() {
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
  if (!user) redirect("/login?next=/settings");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .maybeSingle<{ display_name: string }>();

  const { data: appealable } = await supabase.rpc("my_appealable_items");

  return (
    <div className="mx-auto w-full max-w-2xl space-y-10 px-4 py-8">
      <h1 className="text-2xl font-bold text-text-primary">Settings</h1>

      <section aria-labelledby="settings-profile" className="space-y-4">
        <h2 id="settings-profile" className="text-lg font-semibold text-text-primary">
          Profile
        </h2>
        <DisplayNameForm currentName={profile?.display_name ?? ""} />
      </section>

      <section aria-labelledby="settings-email" className="space-y-4">
        <h2 id="settings-email" className="text-lg font-semibold text-text-primary">
          Email
        </h2>
        <EmailForm />
      </section>
      {isPushEnabled({
        VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
      }) && (
        <section aria-labelledby="settings-push" className="space-y-4">
          <h2 id="settings-push" className="text-lg font-semibold text-text-primary">
            Push notifications
          </h2>
          <p className="text-sm text-text-secondary">
            Get a notification on this device for replies to your posts, group invites, and event
            reminders.
          </p>
          <PushToggle vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? ""} />
        </section>
      )}

      <section aria-labelledby="settings-appeals" className="space-y-4">
        <h2 id="settings-appeals" className="text-lg font-semibold text-text-primary">
          Appeals
        </h2>
        <p className="text-sm text-text-secondary">
          If a report removed one of your posts, comments, or events, you can ask a platform admin
          to restore it. You can appeal each item once.
        </p>
        <AppealsSection items={(appealable ?? []) as AppealableItem[]} />
      </section>

      <section aria-labelledby="settings-data" className="space-y-4">
        <h2 id="settings-data" className="text-lg font-semibold text-text-primary">
          Your data
        </h2>
        <p className="text-sm text-text-secondary">
          Download a copy of your profile, groups, posts, comments, reactions, and invitations.
        </p>
        <Link
          href="/settings/export"
          className="inline-block rounded-xl bg-accent px-4 py-2.5 font-medium text-white hover:bg-accent-light"
        >
          Download my data (JSON)
        </Link>
      </section>

      <section aria-labelledby="settings-delete" className="space-y-4">
        <h2 id="settings-delete" className="text-lg font-semibold text-red-400">
          Delete account
        </h2>
        <p className="text-sm text-text-secondary">
          Deleting your account removes your profile, posts, comments, reactions, group
          memberships, messages, and uploaded files. Groups you own are deleted too. This cannot
          be undone.
        </p>
        <DeleteAccountForm />
      </section>
    </div>
  );
}
