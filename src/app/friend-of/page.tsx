import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import PledgeForm, {
  WithdrawPledgeButton,
  type PlaceOption,
} from "@/app/friend-of/PledgeForm";

interface PledgeRow {
  place_id: string;
  friend_of_places: PlaceOption | null;
}

const linkClass =
  "underline underline-offset-2 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export default async function FriendOfPage() {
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

  if (!user) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <h1 className="mb-6 text-2xl font-semibold text-text-primary">
          Friend of
        </h1>
        <p className="text-text-secondary">
          <Link href="/login?next=/friend-of" className={linkClass}>
            Sign in
          </Link>{" "}
          to pledge to a place.
        </p>
      </div>
    );
  }

  const [{ data: pledgeData }, { data: placeData }] = await Promise.all([
    supabase
      .from("friend_of_pledges")
      .select("place_id, friend_of_places(id, kind, name, country_code)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .returns<PledgeRow[]>(),
    supabase
      .from("friend_of_places")
      .select("id, kind, name, country_code")
      .order("name")
      .returns<PlaceOption[]>(),
  ]);

  const pledges = (pledgeData ?? []).filter(
    (row): row is PledgeRow & { friend_of_places: PlaceOption } =>
      row.friend_of_places != null
  );

  // Friend count per pledged place. friend_of_pledges is readable only by its owner,
  // so friend_of_place_counts returns the counts and no other user IDs.
  const { data: countRows } = await supabase.rpc("friend_of_place_counts", {
    _place_ids: pledges.map((p) => p.place_id),
  });
  const counts = new Map<string, number>();
  for (const row of (countRows ?? []) as { place_id: string; friends: number }[]) {
    counts.set(row.place_id, row.friends);
  }

  // Countries first, then cities, each alphabetical.
  const places = [...(placeData ?? [])].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "country" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="mb-2 text-2xl font-semibold text-text-primary">
        Friend of
      </h1>
      <p className="mb-6 text-text-secondary">
        Pledge to be a Friend of a country or a city. You can pledge to each
        place once.
      </p>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-text-primary">
          Pledge to a place
        </h2>
        <PledgeForm places={places} />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-text-primary">
          Your pledges
        </h2>
        {pledges.length === 0 ? (
          <p className="text-text-secondary">You have no pledges yet.</p>
        ) : (
          <ul className="space-y-3">
            {pledges.map(({ place_id, friend_of_places: place }) => {
              const friends = counts.get(place_id) ?? 0;
              return (
                <li
                  key={place_id}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium text-text-primary">
                      {place.kind === "city"
                        ? `${place.name}, ${place.country_code}`
                        : place.name}
                    </p>
                    <p className="text-sm text-text-secondary">
                      {place.kind === "city" ? "City" : "Country"} ·{" "}
                      {friends} {friends === 1 ? "Friend" : "Friends"}
                    </p>
                  </div>
                  <WithdrawPledgeButton placeId={place_id} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
