import Link from "next/link";
import type { TrendingItem } from "@/lib/sampleFeed";

interface GroupSummary {
  id: string;
  name: string;
}

function GroupList({
  title,
  groups,
  emptyText,
}: {
  title: string;
  groups: GroupSummary[];
  emptyText: string;
}) {
  return (
    <section className="rounded-2xl border border-side-border bg-side-card p-5">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-secondary">
        {title}
      </h2>
      {groups.length === 0 ? (
        <p className="text-xs text-text-secondary/70">{emptyText}</p>
      ) : (
        <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto pr-1">
          {groups.map((g) => (
            <li key={g.id}>
              <Link
                href={`/groups/${g.id}`}
                className="block truncate rounded-lg px-2 py-1.5 text-sm text-text-primary transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                title={g.name}
              >
                {g.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Desktop right column. Trending Now shows real tags (the page computes them
 * from group_tags) and is hidden when there are none, so no placeholder data
 * is presented as live.
 */
export default function RightSidebar({
  trending,
  createdGroups,
  interestedGroups,
  memberGroups,
}: {
  trending: TrendingItem[];
  createdGroups: GroupSummary[];
  interestedGroups: GroupSummary[];
  memberGroups: GroupSummary[];
}) {
  return (
    <aside
      aria-label="Groups and trending"
      className="hidden flex-col gap-6 min-[992px]:flex"
    >
      {/* Group lists */}
      <GroupList
        title="Created Groups"
        groups={createdGroups}
        emptyText="You haven't created any groups yet."
      />
      <GroupList
        title="Interested Groups"
        groups={interestedGroups}
        emptyText="No interested groups yet."
      />
      <GroupList
        title="Member of Groups"
        groups={memberGroups}
        emptyText="You're not a member of any groups yet."
      />

      {/* Trending Now: real tags, ranked by how many groups use them. */}
      {trending.length > 0 && (
        <div className="rounded-2xl border border-side-border bg-side-card p-5">
          <h2 className="mb-4 text-base font-semibold text-text-primary">
            Trending Now
          </h2>
          <ul className="flex max-h-72 flex-col gap-3 overflow-y-auto pr-1">
            {trending.map((item) => (
              <li key={item.tag} className="flex items-center justify-between">
                <Link
                  href={`/groups/browse?q=${encodeURIComponent(item.tag.replace(/^#/, ""))}`}
                  className="text-sm font-medium text-accent underline-offset-2 hover:underline"
                >
                  {item.tag}
                </Link>
                <span className="text-xs text-text-secondary">
                  {item.postCount.toLocaleString()}{" "}
                  {item.postCount === 1 ? "group" : "groups"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
