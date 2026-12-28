import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import InvitationList, { type PendingInvite } from "@/app/groups/InvitationList";
import GroupDirectory, { type GroupCard } from "@/app/groups/GroupDirectory";
import type { Group, Country, GroupCategory } from "@/types/db";
import { inviterLabel } from "@/lib/invites";

export default async function GroupsPage() {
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

  // RLS: can_read_group ensures only public (or member) groups come back.
  const [{ data: groups }, { data: countryRows }, { data: categoryRows }] = await Promise.all([
    supabase
      .from("groups")
      .select("*")
      .eq("is_private", false)
      .order("created_at", { ascending: false })
      .returns<Group[]>(),
    supabase.from("countries").select("code,name").returns<Pick<Country, "code" | "name">[]>(),
    supabase
      .from("group_categories")
      .select("slug,label")
      .order("label")
      .returns<GroupCategory[]>(),
  ]);

  // Pending invitations for the signed-in user's email. my_group_invite_cards returns the
  // group name, which groups RLS hides from non-members of a private group, and the
  // inviter's handle and display name. It never returns the invitee's own fields.
  let invites: PendingInvite[] = [];
  if (user?.email) {
    const { data: inviteRows } = await supabase.rpc("my_group_invite_cards");
    const rows = (inviteRows ?? []) as {
      invite_id: string;
      group_name: string | null;
      invite_recommended: boolean;
      recommended_at: string | null;
      inviter_handle: string | null;
    }[];
    invites = rows.map((row) => ({
      id: row.invite_id,
      groupName: row.group_name ?? "a group",
      recommended: row.invite_recommended,
      inviterLabel: inviterLabel(row.inviter_handle),
    }));
  }

  const cards: GroupCard[] = (groups ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    description: g.description,
    category_slug: g.category_slug,
    city: g.city,
    country_code: g.country_code,
    scope: g.scope,
  }));

  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 pt-8">
        <InvitationList invites={invites} />
      </div>
      <GroupDirectory
        groups={cards}
        categories={(categoryRows ?? []).map((c) => ({ slug: c.slug, label: c.label }))}
        countries={(countryRows ?? []).map((c) => ({ code: c.code, name: c.name }))}
        canCreate={Boolean(user)}
      />
    </>
  );
}
