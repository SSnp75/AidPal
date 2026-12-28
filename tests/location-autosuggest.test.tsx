// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import LocationInterestsSection from "@/app/profile/LocationInterestsSection";
import { suggestCities, saveLocationInterests, clearLocationInterests } from "@/app/profile/actions";
import type { Country } from "@/lib/privacy-settings";

vi.mock("@/app/profile/actions", () => ({
  suggestCities: vi.fn(),
  saveLocationInterests: vi.fn(),
  clearLocationInterests: vi.fn(),
}));

const COUNTRIES: Country[] = [
  { code: "NP", name: "Nepal", flag: null },
  { code: "NZ", name: "New Zealand", flag: null },
  { code: "NL", name: "Netherlands", flag: null },
];

function renderSection() {
  render(
    <LocationInterestsSection
      country={null}
      city={null}
      interests={[]}
      countries={COUNTRIES}
      categories={[]}
      nearby={[]}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "Set location and interests" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

function countryInput() {
  return screen.getByRole("combobox", { name: "Country" }) as HTMLInputElement;
}

function cityInput() {
  return screen.getByRole("combobox", { name: "City" }) as HTMLInputElement;
}

function hiddenCountry() {
  return document.querySelector('input[name="country"]') as HTMLInputElement;
}

beforeEach(() => {
  vi.mocked(suggestCities).mockResolvedValue([]);
  vi.mocked(saveLocationInterests).mockResolvedValue({ ok: true });
  vi.mocked(clearLocationInterests).mockResolvedValue({ ok: true });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("country suggestions", () => {
  it("exposes combobox and listbox roles with expanded state", () => {
    renderSection();
    const input = countryInput();
    expect(input.getAttribute("aria-expanded")).toBe("false");
    fireEvent.change(input, { target: { value: "ne" } });
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("listbox", { name: "Country" })).toBeTruthy();
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("moves with arrow keys, selects with Enter, and stores the two-letter code", () => {
    renderSection();
    const input = countryInput();
    fireEvent.change(input, { target: { value: "ne" } });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input.getAttribute("aria-activedescendant")).toBe("location-country-option-1");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.value).toBe("New Zealand");
    expect(hiddenCountry().value).toBe("NZ");
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes the list on Escape without changing the value", () => {
    renderSection();
    const input = countryInput();
    fireEvent.change(input, { target: { value: "ne" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(hiddenCountry().value).toBe("");
  });

  it("stores the code of a country typed in full without picking a suggestion", () => {
    renderSection();
    fireEvent.change(countryInput(), { target: { value: "nepal" } });
    expect(hiddenCountry().value).toBe("NP");
  });

  it("marks a typed country that is not in the list as invalid", () => {
    renderSection();
    fireEvent.change(countryInput(), { target: { value: "Atlantis" } });
    expect(hiddenCountry().value).toBe("");
    expect(countryInput().validity.valid).toBe(false);
    expect(screen.getByText("Pick a country from the list.")).toBeTruthy();
  });
});

describe("city suggestions", () => {
  it("asks the server for cities in the selected country", async () => {
    vi.mocked(suggestCities).mockResolvedValue(["Kathmandu"]);
    renderSection();
    fireEvent.change(countryInput(), { target: { value: "nepal" } });
    fireEvent.change(cityInput(), { target: { value: "K" } });
    await waitFor(() =>
      expect(vi.mocked(suggestCities)).toHaveBeenLastCalledWith("NP", "K")
    );
    expect(await screen.findByRole("option", { name: "Kathmandu" })).toBeTruthy();
  });

  it("keeps free text that is not a suggestion", async () => {
    vi.mocked(suggestCities).mockResolvedValue(["London"]);
    renderSection();
    fireEvent.change(cityInput(), { target: { value: "Smallville" } });
    await waitFor(() => expect(vi.mocked(suggestCities)).toHaveBeenCalled());
    expect(cityInput().value).toBe("Smallville");
    expect(cityInput().name).toBe("city");
    expect(cityInput().validity.valid).toBe(true);
  });

  it("accepts a city of 100 characters and no more", () => {
    renderSection();
    expect(cityInput().maxLength).toBe(100);
  });
});
