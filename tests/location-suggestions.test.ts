import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  findCountryByName,
  matchCountries,
  suggestCityNames,
  type Country,
} from "@/lib/privacy-settings";

const COUNTRIES: Country[] = [
  { code: "NP", name: "Nepal", flag: null },
  { code: "NZ", name: "New Zealand", flag: null },
  { code: "NL", name: "Netherlands", flag: null },
  { code: "AX", name: "Åland Islands", flag: null },
  { code: "CI", name: "Côte d'Ivoire", flag: null },
  { code: "GB", name: "United Kingdom", flag: null },
];

describe("matchCountries", () => {
  it("matches by starting letters regardless of case", () => {
    expect(matchCountries(COUNTRIES, "ne").map((c) => c.code)).toEqual(["NP", "NZ", "NL"]);
    expect(matchCountries(COUNTRIES, "NEP").map((c) => c.code)).toEqual(["NP"]);
  });

  it("ignores accents in the typed text and in the country name", () => {
    expect(matchCountries(COUNTRIES, "ala").map((c) => c.code)).toEqual(["AX"]);
    expect(matchCountries(COUNTRIES, "Åla").map((c) => c.code)).toEqual(["AX"]);
    expect(matchCountries(COUNTRIES, "cote").map((c) => c.code)).toEqual(["CI"]);
    expect(matchCountries(COUNTRIES, "CÔTE").map((c) => c.code)).toEqual(["CI"]);
  });

  it("does not match letters in the middle of a name", () => {
    expect(matchCountries(COUNTRIES, "pal")).toEqual([]);
  });

  it("returns nothing for an empty query", () => {
    expect(matchCountries(COUNTRIES, "")).toEqual([]);
    expect(matchCountries(COUNTRIES, "   ")).toEqual([]);
  });

  it("shows at most eight suggestions", () => {
    const many: Country[] = Array.from({ length: 12 }, (_, i) => ({
      code: `A${String.fromCharCode(65 + i)}`,
      name: `Aland ${i}`,
      flag: null,
    }));
    expect(matchCountries(many, "al")).toHaveLength(8);
  });
});

describe("findCountryByName", () => {
  it("finds the code for a typed name, ignoring accents and case", () => {
    expect(findCountryByName(COUNTRIES, "nepal")?.code).toBe("NP");
    expect(findCountryByName(COUNTRIES, "aland islands")?.code).toBe("AX");
  });

  it("returns nothing for a partial or unknown name", () => {
    expect(findCountryByName(COUNTRIES, "nep")).toBeUndefined();
    expect(findCountryByName(COUNTRIES, "Atlantis")).toBeUndefined();
    expect(findCountryByName(COUNTRIES, "")).toBeUndefined();
  });
});

type Row = Record<string, unknown>;

/**
 * A stand-in for the Supabase query builder. It records every table it is asked for,
 * and it applies eq and prefix ilike filters to the fixture rows.
 */
function fakeSupabase(tables: Record<string, Row[]>) {
  const tablesQueried: string[] = [];
  const ilikeCalls: [string, string][] = [];
  const eqCalls: [string, unknown][] = [];

  const client = {
    from(table: string) {
      tablesQueried.push(table);
      if (!(table in tables)) {
        throw new Error(`unexpected table: ${table}`);
      }
      let rows = [...tables[table]];
      const builder = {
        select: () => builder,
        limit: (n: number) => {
          rows = rows.slice(0, n);
          return builder;
        },
        eq: (col: string, val: unknown) => {
          eqCalls.push([col, val]);
          rows = rows.filter((r) => r[col] === val);
          return builder;
        },
        ilike: (col: string, pattern: string) => {
          ilikeCalls.push([col, pattern]);
          const literal = pattern
            .replace(/%$/, "")
            .replace(/\\(.)/g, "$1")
            .toLowerCase();
          rows = rows.filter((r) => String(r[col] ?? "").toLowerCase().startsWith(literal));
          return builder;
        },
        returns: () => builder,
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) =>
          Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return builder;
    },
  };

  return { client: client as unknown as SupabaseClient, tablesQueried, ilikeCalls, eqCalls };
}

describe("suggestCityNames", () => {
  const fixtures = {
    groups: [
      { city: "Kathmandu", is_private: false, country_code: "NP" },
      { city: "Kathmandu", is_private: false, country_code: "NP" },
      { city: "Karachi", is_private: false, country_code: "PK" },
    ],
    friend_of_places: [
      { name: "Kampala", kind: "city", country_code: "UG" },
      { name: "London", kind: "city", country_code: "GB" },
    ],
    // Profile data that must never reach suggestions.
    profiles: [{ location_city: "Kalimpong", location_country: "NP" }],
  };

  it("reads only public groups and listed places, never profiles", async () => {
    const { client, tablesQueried } = fakeSupabase(fixtures);
    const names = await suggestCityNames(client, { countryCode: null, query: "K" });
    expect(tablesQueried.sort()).toEqual(["friend_of_places", "groups"]);
    expect(names).not.toContain("Kalimpong");
    expect(names).toEqual(["Kampala", "Karachi", "Kathmandu"]);
  });

  it("filters by the selected country", async () => {
    const { client, eqCalls } = fakeSupabase(fixtures);
    const names = await suggestCityNames(client, { countryCode: "NP", query: "K" });
    expect(eqCalls).toContainEqual(["country_code", "NP"]);
    expect(names).toEqual(["Kathmandu"]);
  });

  it("lists each city once", async () => {
    const { client } = fakeSupabase({
      groups: [{ city: "London", is_private: false }],
      friend_of_places: [{ name: "London", kind: "city" }],
    });
    const names = await suggestCityNames(client, { countryCode: null, query: "lon" });
    expect(names).toEqual(["London"]);
  });

  it("escapes LIKE wildcards so typed text is matched literally", async () => {
    const { client, ilikeCalls } = fakeSupabase(fixtures);
    await suggestCityNames(client, { countryCode: null, query: "K%_" });
    expect(ilikeCalls.every(([, pattern]) => pattern === "K\\%\\_%")).toBe(true);
  });

  it("returns nothing for blank input and queries nothing", async () => {
    const { client, tablesQueried } = fakeSupabase(fixtures);
    expect(await suggestCityNames(client, { countryCode: null, query: "  " })).toEqual([]);
    expect(tablesQueried).toEqual([]);
  });
});
