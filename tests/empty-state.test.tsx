// @vitest-environment jsdom
import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import EmptyState from "@/components/EmptyState";

afterEach(() => {
  cleanup();
});

describe("EmptyState", () => {
  it("renders the message and a link whose href is actionHref", () => {
    render(
      <EmptyState
        message="No events yet."
        actionHref="/events/new"
        actionLabel="Create an event"
      />
    );

    expect(screen.getByText("No events yet.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Create an event" });
    expect(link.getAttribute("href")).toBe("/events/new");
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("renders the optional heading as an h2", () => {
    render(
      <EmptyState
        heading="Invitations"
        message="You have no pending invitations."
        actionHref="/groups/browse"
        actionLabel="Browse groups"
      />
    );

    const heading = screen.getByRole("heading", { level: 2, name: "Invitations" });
    expect(heading).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});
