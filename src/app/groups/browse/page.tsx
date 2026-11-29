import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import type { Group, Country, GroupCategory } from "@/types/db";

export const metadata = { title: "Browse Groups — aidPAL" };

const PAGE_SIZE = 24;
const GROUP_COLUMNS =
  "id,name,description,is_private,owner_id,created_at,country_code,city,category_slug,scope";

type Search = {
  country?: string;
  category?: string;
  q?: string;
  page?: string;
};

/**
 * Keep letters, digits, spaces, "_" and "-". Everything else (commas,
 * parentheses, wildcards) has meaning in PostgREST filter syntax, so it is
 * replaced with a space before the term reaches a query.
 */
function cleanTerm(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{N}\s_-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function GroupCard({
  g,
  countryName,
  categoryLabel,
}: {
  g: Group;
  countryName: Map<string, Country>;
  categoryLabel: Map<string, string>;
}) {
  const c = g.country_code ? countryName.get(g.country_code) : undefined;
  return (
    // The title link's ::after covers the whole card, so the entire card is
    // one tap/click target (the card is "relative" to contain the overlay).
    <li className="relative rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-side-card">
      <Link
        href={`/groups/${g.id}`}
        className="font-medium text-text-primary underline-offset-2 hover:underline after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {g.name}
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
        {g.category_slug && (
          <span className="rounded-full bg-side-card px-2 py-0.5">
            {categoryLabel.get(g.category_slug) ?? g.category_slug}
          </span>
        )}
        <span className="rounded-full bg-side-card px-2 py-0.5 capitalize">
          {g.scope}
        </span>
        {c && (
          <span>
            {c.name}
            {g.city ? ` · ${g.city}` : ""}
          </span>
        )}
        {!c && g.scope === "global" && (
          <span>
            <span aria-hidden="true">🌍</span> Global
          </span>
        )}
      </div>
      {g.description && (
        <p className="mt-2 line-clamp-2 text-sm text-text-secondary">
          {g.description}
        </p>
      )}
    </li>
  );
}

export default async function BrowseGroupsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <SupabaseNotConfigured />
      </div>
    );
  }

  const params = await searchParams;
  const country = typeof params.country === "string" ? params.country : "";
  const category = typeof params.category === "string" ? params.category : "";
  const q = typeof params.q === "string" ? cleanTerm(params.q) : "";
  const pageNum = Math.max(
    1,
    Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1
  );
  const from = (pageNum - 1) * PAGE_SIZE;

  const supabase = await createClient();

  // Facet source: only the two columns needed for the dropdown counts.
  // Reference labels for display.
  const [{ data: facetRows }, { data: countryRows }, { data: categoryRows }] =
    await Promise.all([
      supabase
        .from("groups")
        .select("country_code,category_slug")
        .returns<{ country_code: string | null; category_slug: string | null }[]>(),
      supabase.from("countries").select("code,name,flag").returns<Country[]>(),
      supabase
        .from("group_categories")
        .select("slug,label")
        .returns<GroupCategory[]>(),
    ]);

  const countryName = new Map((countryRows ?? []).map((c) => [c.code, c]));
  const categoryLabel = new Map(
    (categoryRows ?? []).map((c) => [c.slug, c.label])
  );

  // Keyword matches a group by name OR by one of its tags. Tags are stored
  // hyphenated, so spaces in the term are matched as hyphens.
  let tagIds: string[] = [];
  if (q) {
    const { data: tagRows } = await supabase
      .from("group_tags")
      .select("group_id")
      .ilike("tag", `%${q.replace(/\s+/g, "-")}%`)
      .limit(500)
      .returns<{ group_id: string }[]>();
    tagIds = [...new Set((tagRows ?? []).map((t) => t.group_id))];
  }

  // Filtering, ordering and paging all happen in the database.
  let query = supabase
    .from("groups")
    .select(GROUP_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false });
  if (country) query = query.eq("country_code", country);
  if (category) query = query.eq("category_slug", category);
  if (q) {
    const ors = [`name.ilike.%${q}%`];
    if (tagIds.length > 0) ors.push(`id.in.(${tagIds.join(",")})`);
    query = query.or(ors.join(","));
  }
  const { data: pageRows, count } = await query
    .range(from, from + PAGE_SIZE - 1)
    .returns<Group[]>();
  const groups = pageRows ?? [];
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Global / online groups are surfaced only on the unfiltered first page.
  const showGlobal = !country && !category && !q && pageNum === 1;
  let globalGroups: Group[] = [];
  if (showGlobal) {
    const { data } = await supabase
      .from("groups")
      .select(GROUP_COLUMNS)
      .or("country_code.is.null,scope.eq.global")
      .order("created_at", { ascending: false })
      .limit(12)
      .returns<Group[]>();
    globalGroups = data ?? [];
  }

  // Facet dropdown options, derived only from groups that exist.
  const countryFacet = new Map<string, number>();
  const categoryFacet = new Map<string, number>();
  for (const g of facetRows ?? []) {
    if (g.country_code)
      countryFacet.set(g.country_code, (countryFacet.get(g.country_code) ?? 0) + 1);
    if (g.category_slug)
      categoryFacet.set(
        g.category_slug,
        (categoryFacet.get(g.category_slug) ?? 0) + 1
      );
  }

  function pageHref(p: number): string {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (country) sp.set("country", country);
    if (category) sp.set("category", category);
    if (p > 1) sp.set("page", String(p));
    const s = sp.toString();
    return s ? `/groups/browse?${s}` : "/groups/browse";
  }

  const selectClass =
    "rounded-lg border border-border bg-card px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
  const hasFilter = Boolean(country || category || q);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-text-primary">
          Browse Groups
        </h1>
        <Link
          href="/groups"
          className="text-sm text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
        >
          All groups
        </Link>
      </div>

      {/* Filters: submitting resets to page 1 (page is not a form field). */}
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="q" className="text-xs text-text-secondary">
            Search name or tag
          </label>
          <input
            id="q"
            name="q"
            type="text"
            defaultValue={q}
            placeholder="e.g. cleanup"
            className={selectClass}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="country" className="text-xs text-text-secondary">
            Country
          </label>
          <select id="country" name="country" defaultValue={country} className={selectClass}>
            <option value="">Any country</option>
            {[...countryFacet.keys()]
              .map((code) => countryName.get(code))
              .filter((c): c is Country => Boolean(c))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({countryFacet.get(c.code)})
                </option>
              ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="category" className="text-xs text-text-secondary">
            Category
          </label>
          <select id="category" name="category" defaultValue={category} className={selectClass}>
            <option value="">Any category</option>
            {[...categoryFacet.keys()]
              .sort((a, b) =>
                (categoryLabel.get(a) ?? a).localeCompare(categoryLabel.get(b) ?? b)
              )
              .map((slug) => (
                <option key={slug} value={slug}>
                  {categoryLabel.get(slug) ?? slug} ({categoryFacet.get(slug)})
                </option>
              ))}
          </select>
        </div>
        <button
          type="submit"
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Filter
        </button>
        {hasFilter && (
          <Link
            href="/groups/browse"
            className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary"
          >
            Clear
          </Link>
        )}
      </form>

      {/* Results */}
      {total === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-center">
          <p className="text-text-primary">No groups match these filters.</p>
          <p className="mt-1 text-sm text-text-secondary">
            Try clearing a filter, or{" "}
            <Link href="/groups/new" className="text-accent underline underline-offset-2">
              start a new group
            </Link>{" "}
            for this cause.
          </p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-xs text-text-secondary">
            Showing {from + 1}–{Math.min(from + PAGE_SIZE, total)} of {total}
          </p>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {groups.map((g) => (
              <GroupCard
                key={g.id}
                g={g}
                countryName={countryName}
                categoryLabel={categoryLabel}
              />
            ))}
          </ul>

          {totalPages > 1 && (
            <nav aria-label="Pagination" className="mt-6 flex items-center justify-between">
              {pageNum > 1 ? (
                <Link
                  href={pageHref(pageNum - 1)}
                  className="rounded-lg border border-border px-4 py-2 text-sm text-text-primary hover:bg-card"
                >
                  ← Previous
                </Link>
              ) : (
                <span />
              )}
              <span className="text-xs text-text-secondary">
                Page {pageNum} of {totalPages}
              </span>
              {pageNum < totalPages ? (
                <Link
                  href={pageHref(pageNum + 1)}
                  className="rounded-lg border border-border px-4 py-2 text-sm text-text-primary hover:bg-card"
                >
                  Next →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}

      {/* Global / online groups (first unfiltered page only). */}
      {globalGroups.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-semibold text-text-primary">
            <span aria-hidden="true">🌍</span> Global &amp; online groups
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {globalGroups.map((g) => (
              <GroupCard
                key={`go-${g.id}`}
                g={g}
                countryName={countryName}
                categoryLabel={categoryLabel}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
