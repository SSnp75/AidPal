import { describe, it, expect } from "vitest";
import { GROUP_CATEGORY_SLUGS } from "@/lib/validation";
import { validatePrivacySettings, MAX_INTERESTS } from "@/lib/privacy-settings";

const CITY_NEEDS_COUNTRY = "Choose a country before a city.";
const INTEREST_ERROR = "Choose topics from the list.";

describe("validatePrivacySettings: country", () => {
  it("accepts a valid country code", () => {
    expect(validatePrivacySettings({ country: "NP", city: null, interests: [] })).toMatchObject({
      ok: true,
      value: { country: "NP" },
    });
  });

  it("uppercases a lowercase country code", () => {
    expect(validatePrivacySettings({ country: "np", city: null, interests: [] })).toMatchObject({
      ok: true,
      value: { country: "NP" },
    });
  });

  it("rejects a three-letter country code", () => {
    expect(validatePrivacySettings({ country: "NPL", city: null, interests: [] })).toMatchObject({
      ok: false,
      fieldErrors: { country: "Pick a country from the list." },
    });
  });

  it("rejects a country code with a digit", () => {
    expect(validatePrivacySettings({ country: "1A", city: null, interests: [] })).toMatchObject({
      ok: false,
      fieldErrors: { country: "Pick a country from the list." },
    });
  });

  it("treats an empty country as no country", () => {
    expect(validatePrivacySettings({ country: "", city: null, interests: [] })).toEqual({
      ok: true,
      value: { country: null, city: null, interests: [] },
    });
  });

  it("treats a null country as no country", () => {
    expect(validatePrivacySettings({ country: null, city: null, interests: [] })).toMatchObject({
      ok: true,
      value: { country: null },
    });
  });
});

describe("validatePrivacySettings: city", () => {
  it("accepts a 100-character city when a country is set", () => {
    const city = "a".repeat(100);
    expect(validatePrivacySettings({ country: "NP", city, interests: [] })).toMatchObject({
      ok: true,
      value: { city },
    });
  });

  it("rejects a 101-character city", () => {
    expect(
      validatePrivacySettings({ country: "NP", city: "a".repeat(101), interests: [] })
    ).toMatchObject({
      ok: false,
      fieldErrors: { city: "City must be 100 characters or fewer." },
    });
  });

  it("treats a whitespace-only city as no city", () => {
    expect(validatePrivacySettings({ country: "NP", city: "   ", interests: [] })).toMatchObject({
      ok: true,
      value: { city: null },
    });
  });

  it("rejects a non-string city", () => {
    expect(validatePrivacySettings({ country: "NP", city: 42, interests: [] })).toMatchObject({
      ok: false,
      fieldErrors: { city: "Invalid city." },
    });
  });

  it("rejects a city when no country is set", () => {
    expect(validatePrivacySettings({ country: null, city: "Kathmandu", interests: [] })).toMatchObject({
      ok: false,
      fieldErrors: { city: CITY_NEEDS_COUNTRY },
    });
  });
});

describe("validatePrivacySettings: interests", () => {
  it("accepts every seeded category slug", () => {
    const result = validatePrivacySettings({
      country: null,
      city: null,
      interests: [...GROUP_CATEGORY_SLUGS],
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.interests).toHaveLength(MAX_INTERESTS);
  });

  it.each([
    ["a label instead of a slug", "Environment"],
    ["an abbreviation", "env"],
    ["an empty string", ""],
    ["an injected string", "environment;drop"],
    ["a non-string", 7],
  ])("rejects %s", (_label, value) => {
    expect(validatePrivacySettings({ country: null, city: null, interests: [value] })).toEqual({
      ok: false,
      fieldErrors: { interests: INTEREST_ERROR },
    });
  });

  it("removes duplicate slugs", () => {
    expect(
      validatePrivacySettings({ country: null, city: null, interests: ["health", "health"] })
    ).toMatchObject({ ok: true, value: { interests: ["health"] } });
  });

  it("sorts the slugs", () => {
    expect(
      validatePrivacySettings({ country: null, city: null, interests: ["travel", "animals"] })
    ).toMatchObject({ ok: true, value: { interests: ["animals", "travel"] } });
  });

  it("accepts an empty list", () => {
    expect(validatePrivacySettings({ country: null, city: null, interests: [] })).toMatchObject({
      ok: true,
      value: { interests: [] },
    });
  });
});

describe("validatePrivacySettings: combined", () => {
  it("returns the normalized value for valid input", () => {
    expect(
      validatePrivacySettings({
        country: " np ",
        city: "  Kathmandu ",
        interests: ["health", "education", "health"],
      })
    ).toEqual({
      ok: true,
      value: {
        country: "NP",
        city: "Kathmandu",
        interests: ["education", "health"],
      },
    });
  });

  it("reports every bad field at once", () => {
    expect(
      validatePrivacySettings({ country: "XYZW", city: "a".repeat(101), interests: ["nope"] })
    ).toEqual({
      ok: false,
      fieldErrors: {
        country: "Pick a country from the list.",
        city: "City must be 100 characters or fewer.",
        interests: INTEREST_ERROR,
      },
    });
  });
});
