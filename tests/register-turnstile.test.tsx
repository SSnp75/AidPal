// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import RegisterForm from "@/app/register/RegisterForm";

vi.mock("@/app/auth/actions", () => ({
  signUp: vi.fn(),
}));

const scriptProps: Array<Record<string, unknown>> = [];
vi.mock("next/script", () => ({
  default: (props: Record<string, unknown>) => {
    scriptProps.push(props);
    return null;
  },
}));

afterEach(() => {
  cleanup();
  scriptProps.length = 0;
});

describe("RegisterForm Turnstile", () => {
  it("renders no Turnstile container or script when the site key is null", () => {
    const { container } = render(<RegisterForm turnstileSiteKey={null} />);
    expect(container.querySelector(".cf-turnstile")).toBeNull();
    expect(scriptProps).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Register" })).toBeTruthy();
  });

  it("renders the widget with the site key and loads the script when the key is set", () => {
    const { container } = render(<RegisterForm turnstileSiteKey="site-123" />);
    const widget = container.querySelector(".cf-turnstile");
    expect(widget).not.toBeNull();
    expect(widget?.getAttribute("data-sitekey")).toBe("site-123");
    expect(scriptProps).toHaveLength(1);
    expect(scriptProps[0]).toMatchObject({
      src: "https://challenges.cloudflare.com/turnstile/v0/api.js",
      strategy: "afterInteractive",
    });
  });
});
