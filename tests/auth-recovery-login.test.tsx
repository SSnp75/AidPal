// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import LoginForm from "@/app/login/LoginForm";

vi.mock("@/app/auth/actions", () => ({ signIn: vi.fn() }));

afterEach(() => {
  cleanup();
});

describe("LoginForm password recovery link", () => {
  it("links 'Forgot password?' to /forgot-password", () => {
    render(<LoginForm next="/" authError={false} />);
    const link = screen.getByRole("link", { name: "Forgot password?" });
    expect(link.getAttribute("href")).toBe("/forgot-password");
  });
});
