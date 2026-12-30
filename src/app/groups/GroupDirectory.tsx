"use client";

import Link from "next/link";
import { useState } from "react";
import { normalizeForMatch } from "@/lib/privacy-settings";
import EmptyState from "@/components/EmptyState";

export type GroupCard = {
  id: string;
  name: string;
  description: string | null;
  category_slug: string | null;
  city: string | null;
  country_code: string | null;
  scope: string;
};

export type CategoryOption = { slug: string; label: string };
export type CountryOption = { code: string; name: string };

interface Props {
  groups: GroupCard[];
  categories: CategoryOption[];
  countries: CountryOption[];
  canCreate: boolean;
}

const CONTROL_CLASS =
  "min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-base text-text-primary placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export default function GroupDirectory({ groups, categories, countries, canCreate }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");

  const categoryLabel = new Map(categories.map((c) => [c.slug, c.label]));
  const countryName = new Map(countries.map((c) => [c.code, c.name]));

  const needle = normalizeForMatch(query);
  const visible = groups.filter((g) => {
    if (category && g.category_slug !== category) return false;
    return needle === "" || normalizeForMatch(g.name).includes(needle);
  });
  const filtering = needle !== "" || category !== "";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-text-primary">Public Groups</h1>
        {canCreate && (
          <Link
            href="/groups/new"
            className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-primary"
          >
            New Group
          </Link>
        )}
      </div>

      <div role="search" className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor="group-search" className="text-sm text-text-primary">
            Search by group name
          </label>
          <input
            id="group-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. clean-up"
            autoComplete="off"
            className={CONTROL_CLASS}
          />
        </div>
        <div className="flex flex-col gap-1 sm:w-64">
          <label htmlFor="group-category" className="text-sm text-text-primary">
            Category
          </label>
          <select
            id="group-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={CONTROL_CLASS}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {groups.length === 0 ? (
        <EmptyState
          message="No public groups yet. Start one and invite people."
          actionHref="/groups/new"
          actionLabel="Create a group"
        />
      ) : visible.length === 0 ? (
        <p role="status" className="rounded-xl border border-border bg-card p-6 text-text-primary">
          No groups match your search. Try another word or category.
        </p>
      ) : (
        <>
          {filtering && (
            <p role="status" className="mb-3 text-sm text-text-secondary">
              Showing {visible.length} of {groups.length} groups.
            </p>
          )}
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((g) => {
              const place = [g.city, g.country_code ? countryName.get(g.country_code) : null]
                .filter(Boolean)
                .join(", ");
              const location =
                place || (g.scope === "global" ? "Global or online" : "Location not set");
              return (
                <li
                  key={g.id}
                  className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4"
                >
                  <h2 className="break-words text-lg font-semibold text-text-primary">
                    {g.name}
                  </h2>
                  {g.description && (
                    <p className="line-clamp-1 text-sm text-text-secondary">{g.description}</p>
                  )}
                  <p className="text-xs text-text-secondary">
                    Category: {(g.category_slug && categoryLabel.get(g.category_slug)) || "None"}
                  </p>
                  <p className="text-xs text-text-secondary">Location: {location}</p>
                  <Link
                    href={`/groups/${g.id}`}
                    className="mt-auto inline-flex min-h-11 items-center self-start rounded-lg px-1 text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                  >
                    Open group
                    <span className="sr-only">: {g.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
