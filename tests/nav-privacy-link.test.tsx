// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: () => false,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));
vi.mock("@/app/auth/actions", () => ({
  signOut: async () => {},
}));

import NavBar from "@/components/NavBar";

afterEach(() => cleanup());

describe("top navigation Privacy link", () => {
  it("links to /privacy in the top bar and in the mobile menu", async () => {
    render(await NavBar());

    const topBar = screen.getByRole("navigation", { name: "Main navigation" });
    expect(
      within(topBar).getByRole("link", { name: "Privacy" }).getAttribute("href")
    ).toBe("/privacy");

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    expect(
      within(drawer).getByRole("link", { name: "Privacy" }).getAttribute("href")
    ).toBe("/privacy");
  });
});
