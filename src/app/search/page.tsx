import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import ScopeBadge from "@/components/ScopeBadge";
import { parseSearchQuery, SEARCH_LIMIT } from "@/lib/search";
import type { EventScope } from "@/types/db";
import SearchForm from "./SearchForm";

type GroupHit = { id: string; name: string; description: string | null };
type EventHit = { id: string; title: string; starts_at: string | null; scope: EventScope };

const linkClass =
  "underline underline-offset-2 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <SupabaseNotConfigured />
      </div>
    );
  }

  const rawQ = (await searchParams).q;
  const q = Array.isArray(rawQ) ? rawQ[0] : rawQ;
  const hasQuery = (q ?? "").trim() !== "";
  const parsed = hasQuery ? parseSearchQuery(q) : null;

  let groups: GroupHit[] = [];
  let events: EventHit[] = [];

  if (parsed?.ok) {
    const supabase = await createClient();
    const pattern = `%${parsed.term}%`;

    // Two queries keep user input out of .or(). Name matches come first.
    const [byName, byDescription, eventsRes] = await Promise.all([
      supabase
        .from("groups")
        .select("id,name,description")
        .ilike("name", pattern)
        .limit(SEARCH_LIMIT)
        .returns<GroupHit[]>(),
      supabase
        .from("groups")
        .select("id,name,description")
        .ilike("description", pattern)
        .limit(SEARCH_LIMIT)
        .returns<GroupHit[]>(),
      supabase
        .from("events")
        .select("id,title,starts_at,scope")
        .ilike("title", pattern)
        .limit(SEARCH_LIMIT)
        .returns<EventHit[]>(),
    ]);

    const seen = new Set<string>();
    for (const g of [...(byName.data ?? []), ...(byDescription.data ?? [])]) {
      if (seen.has(g.id)) continue;
      seen.add(g.id);
      groups.push(g);
    }
    groups = groups.slice(0, SEARCH_LIMIT);
    events = eventsRes.data ?? [];
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold text-text-primary">Search</h1>
      <SearchForm defaultValue={q ?? ""} />

      {!hasQuery ? null : parsed && !parsed.ok ? (
        <p role="alert" className="text-text-secondary">
          {parsed.error}
        </p>
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="mb-3 text-lg font-semibold text-text-primary">Groups</h2>
            {groups.length === 0 ? (
              <p className="text-text-secondary">No groups match your search.</p>
            ) : (
              <ul className="space-y-3">
                {groups.map((g) => (
                  <li key={g.id} className="rounded-2xl border border-border bg-card p-4">
                    <Link href={`/groups/${g.id}`} className={`${linkClass} font-medium text-text-primary`}>
                      {g.name}
                    </Link>
                    {g.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-text-secondary">{g.description}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-text-primary">Events</h2>
            {events.length === 0 ? (
              <p className="text-text-secondary">No events match your search.</p>
            ) : (
              <ul className="space-y-3">
                {events.map((e) => (
                  <li key={e.id} className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/events/${e.id}`} className={`${linkClass} font-medium text-text-primary`}>
                        {e.title}
                      </Link>
                      <ScopeBadge scope={e.scope} />
                    </div>
                    {e.starts_at && (
                      <p className="mt-1 text-sm text-text-secondary">
                        {new Date(e.starts_at).toLocaleString()}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
