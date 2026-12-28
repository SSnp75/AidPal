// @vitest-environment jsdom
import { afterEach, describe, it, expect } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import GroupDirectory, { type GroupCard } from "@/app/groups/GroupDirectory";

const GROUPS: GroupCard[] = [
  {
    id: "g1",
    name: "River Clean-up",
    description: "Weekly litter pick along the river.",
    category_slug: "environment",
    city: "Kathmandu",
    country_code: "NP",
    scope: "local",
  },
  {
    id: "g2",
    name: "Reading Circle",
    description: null,
    category_slug: "education",
    city: null,
    country_code: "GB",
    scope: "national",
  },
  {
    id: "g3",
    name: "Café Helpers",
    description: "Food rescue for the café on Main Street.",
    category_slug: "food-hunger",
    city: null,
    country_code: null,
    scope: "global",
  },
];

const CATEGORIES = [
  { slug: "environment", label: "Environment" },
  { slug: "education", label: "Education" },
  { slug: "food-hunger", label: "Food & Hunger" },
];

const COUNTRIES = [
  { code: "NP", name: "Nepal" },
  { code: "GB", name: "United Kingdom" },
];

function renderDirectory(groups: GroupCard[] = GROUPS) {
  return render(
    <GroupDirectory
      groups={groups}
      categories={CATEGORIES}
      countries={COUNTRIES}
      canCreate={true}
    />
  );
}

function cardFor(name: string): HTMLElement {
  const heading = screen.getByRole("heading", { level: 2, name });
  return heading.closest("li") as HTMLElement;
}

afterEach(() => cleanup());

describe("GroupDirectory filters", () => {
  it("filters by name, ignoring case and accents", () => {
    renderDirectory();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search by group name" }), {
      target: { value: "CAFE" },
    });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Café Helpers",
    ]);
  });

  it("filters by category", () => {
    renderDirectory();
    fireEvent.change(screen.getByRole("combobox", { name: "Category" }), {
      target: { value: "education" },
    });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Reading Circle",
    ]);
  });

  it("combines name and category filters", () => {
    renderDirectory();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search by group name" }), {
      target: { value: "clean" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Category" }), {
      target: { value: "education" },
    });
    expect(screen.getByRole("status").textContent).toBe(
      "No groups match your search. Try another word or category."
    );
  });

  it("lists every category from the category table in the select", () => {
    renderDirectory();
    const options = within(screen.getByRole("combobox", { name: "Category" }))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(options).toEqual(["All categories", "Environment", "Education", "Food & Hunger"]);
  });

  it("shows a message when nothing matches", () => {
    renderDirectory();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search by group name" }), {
      target: { value: "zzz" },
    });
    expect(
      screen.getByText("No groups match your search. Try another word or category.")
    ).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
  });
});

describe("GroupDirectory cards", () => {
  it("shows each card's category and location", () => {
    renderDirectory();
    const river = cardFor("River Clean-up");
    expect(within(river).getByText("Category: Environment")).toBeTruthy();
    expect(within(river).getByText("Location: Kathmandu, Nepal")).toBeTruthy();

    const reading = cardFor("Reading Circle");
    expect(within(reading).getByText("Category: Education")).toBeTruthy();
    expect(within(reading).getByText("Location: United Kingdom")).toBeTruthy();

    const cafe = cardFor("Café Helpers");
    expect(within(cafe).getByText("Location: Global or online")).toBeTruthy();
  });

  it("shows the description on one line when there is one", () => {
    renderDirectory();
    const river = cardFor("River Clean-up");
    expect(within(river).getByText("Weekly litter pick along the river.").className).toContain(
      "line-clamp-1"
    );
    expect(cardFor("Reading Circle").querySelector(".line-clamp-1")).toBeNull();
  });

  it("gives every card an Open group anchor with a visible focus style", () => {
    renderDirectory();
    const links = screen.getAllByRole("link", { name: /Open group/ });
    expect(links).toHaveLength(3);
    for (const link of links) {
      expect(link.tagName).toBe("A");
      expect(link.getAttribute("href")).toMatch(/^\/groups\/g[123]$/);
      expect(link.className).toContain("focus-visible:ring-2");
      expect(link.className).toContain("min-h-11");
    }
    expect(screen.getByRole("link", { name: "Open group: River Clean-up" }).getAttribute("href")).toBe(
      "/groups/g1"
    );
  });

  it("keeps the New Group link labelled", () => {
    renderDirectory();
    expect(screen.getByRole("link", { name: "New Group" }).getAttribute("href")).toBe("/groups/new");
  });
});
