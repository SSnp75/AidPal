// @vitest-environment jsdom
import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import PrivacyPage from "@/app/privacy/page";

afterEach(() => cleanup());

describe("/privacy page", () => {
  it("renders the Privacy Notice heading", () => {
    render(<PrivacyPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Privacy Notice" })
    ).toBeTruthy();
  });

  it("shows the contact email", () => {
    const { container } = render(<PrivacyPage />);
    expect(container.textContent).toContain("siddhartha75@hotmail.com");
  });

  it("states that location and interests are optional and user-chosen", () => {
    const { container } = render(<PrivacyPage />);
    expect(container.textContent).toContain(
      "Location (optional): your country and city only"
    );
    expect(container.textContent).toContain(
      "Interests (optional): topics you choose yourself"
    );
  });
});
