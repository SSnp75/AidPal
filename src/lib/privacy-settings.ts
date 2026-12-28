import type { SupabaseClient } from "@supabase/supabase-js";
import {
  GROUP_CATEGORY_SLUGS,
  isGroupCategorySlug,
  validateCity,
  validateCountryCode,
} from "@/lib/validation";

/** Profile columns that hold private location and interests. */
export const PRIVACY_COLUMNS = ["location_country", "location_city", "interests"] as const;

/** Profile columns that anon and authenticated roles may read (see schema.sql column grants). */
export const PROFILE_GRANTED_COLUMNS = [
  "id",
  "display_name",
  "avatar_url",
  "bio",
  "is_admin",
  "created_at",
  "updated_at",
  "handle",
] as const;

/** Explicit column list for profile reads. Never includes PRIVACY_COLUMNS. */
export const PROFILE_PAGE_SELECT =
  "id, display_name, handle, avatar_url, bio, created_at, updated_at";

export const MAX_INTERESTS = GROUP_CATEGORY_SLUGS.length;

export type PrivacySettingsFieldErrors = {
  country?: string;
  city?: string;
  interests?: string;
};

export type PrivacySettingsValue = {
  country: string | null;
  city: string | null;
  interests: string[];
};

export type PrivacySettingsResult =
  | { ok: true; value: PrivacySettingsValue }
  | { ok: false; fieldErrors: PrivacySettingsFieldErrors };

/** One row from the countries table. */
export type Country = { code: string; name: string; flag: string | null };

/** One row from the group_categories table. */
export type GroupCategory = { slug: string; label: string };

/** One row from events_near_me. Only groups and group events appear here. */
export type NearbyItem = {
  item_type: "group" | "event";
  item_id: string;
  title: string;
  group_id: string;
  starts_at: string | null;
  city: string | null;
  country_code: string | null;
};

const INTEREST_ERROR = "Choose topics from the list.";
const CITY_NEEDS_COUNTRY_ERROR = "Choose a country before a city.";

/**
 * Validates the user's location and topics before they reach the database.
 * The database repeats these checks in set_my_privacy_settings.
 */
export function validatePrivacySettings({
  country,
  city,
  interests,
}: {
  country: unknown;
  city: unknown;
  interests: unknown[];
}): PrivacySettingsResult {
  const fieldErrors: PrivacySettingsFieldErrors = {};

  const countryResult = validateCountryCode(country);
  if (!countryResult.ok) fieldErrors.country = countryResult.error;

  const cityResult = validateCity(city);
  if (!cityResult.ok) {
    fieldErrors.city = cityResult.error;
  } else if (cityResult.value !== null && countryResult.ok && countryResult.value === null) {
    fieldErrors.city = CITY_NEEDS_COUNTRY_ERROR;
  }

  if (!interests.every(isGroupCategorySlug)) {
    fieldErrors.interests = INTEREST_ERROR;
  }

  if (Object.keys(fieldErrors).length > 0 || !countryResult.ok || !cityResult.ok) {
    return { ok: false, fieldErrors };
  }

  const slugs = interests.filter(isGroupCategorySlug);
  const unique = [...new Set(slugs)].sort();

  return {
    ok: true,
    value: {
      country: countryResult.value,
      city: cityResult.value,
      interests: unique,
    },
  };
}

/** Lowercases and strips accents, so "Åland" and "aland" compare equal. */
export function normalizeForMatch(raw: string): string {
  return raw.normalize("NFD").replace(/\p{M}+/gu, "").toLocaleLowerCase("en").trim();
}

/** Countries whose name starts with the typed letters. Accents and case are ignored. */
export function matchCountries(countries: Country[], query: string, limit = 8): Country[] {
  const q = normalizeForMatch(query);
  if (q === "") return [];
  return countries.filter((c) => normalizeForMatch(c.name).startsWith(q)).slice(0, limit);
}

/** The country whose name equals the typed text, ignoring accents and case. */
export function findCountryByName(countries: Country[], name: string): Country | undefined {
  const n = normalizeForMatch(name);
  if (n === "") return undefined;
  return countries.find((c) => normalizeForMatch(c.name) === n);
}

export const CITY_SUGGESTION_LIMIT = 8;
const CITY_QUERY_MAX = 100;

/**
 * City names for the location form. Two sources only: the city on public groups,
 * and the seeded friend_of_places cities. Profile tables are never read, because
 * profile locations are private. Matches names that start with the typed text.
 */
export async function suggestCityNames(
  supabase: SupabaseClient,
  { countryCode, query }: { countryCode: string | null; query: string }
): Promise<string[]> {
  const typed = query.trim().slice(0, CITY_QUERY_MAX);
  if (typed === "") return [];
  // Escape LIKE wildcards so the typed text is matched literally.
  const pattern = `${typed.replace(/[\\%_]/g, "\\$&")}%`;

  let groupQuery = supabase
    .from("groups")
    .select("city")
    .eq("is_private", false)
    .ilike("city", pattern)
    .limit(50);
  let placeQuery = supabase
    .from("friend_of_places")
    .select("name")
    .eq("kind", "city")
    .ilike("name", pattern)
    .limit(50);
  if (countryCode) {
    groupQuery = groupQuery.eq("country_code", countryCode);
    placeQuery = placeQuery.eq("country_code", countryCode);
  }

  const [{ data: groupRows }, { data: placeRows }] = await Promise.all([
    groupQuery.returns<{ city: string | null }[]>(),
    placeQuery.returns<{ name: string }[]>(),
  ]);

  const names = [
    ...(groupRows ?? []).map((r) => r.city ?? ""),
    ...(placeRows ?? []).map((r) => r.name),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const key = normalizeForMatch(name);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    out.push(name.trim());
  }
  return out.sort((a, b) => a.localeCompare(b)).slice(0, CITY_SUGGESTION_LIMIT);
}
