// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import axe from "axe-core";
import LoginForm from "@/app/login/LoginForm";
import RegisterForm from "@/app/register/RegisterForm";
import ForgotPasswordForm from "@/app/forgot-password/ForgotPasswordForm";
import ResetPasswordForm from "@/app/reset-password/ResetPasswordForm";
import DisplayNameForm from "@/app/settings/DisplayNameForm";
import EmailForm from "@/app/settings/EmailForm";
import DeleteAccountForm from "@/app/settings/DeleteAccountForm";
import EmptyState from "@/components/EmptyState";

// Server action modules use "use server" and import Supabase. Replace them so
// the forms render without loading the server client.
vi.mock("@/app/auth/actions", () => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
  requestPasswordReset: vi.fn(),
  updatePassword: vi.fn(),
}));
vi.mock("@/app/settings/actions", () => ({
  updateDisplayName: vi.fn(),
  updateEmail: vi.fn(),
  deleteMyAccount: vi.fn(),
}));

afterEach(() => {
  cleanup();
});

// jsdom cannot compute colour, so colour-contrast is checked by hand and
// recorded in docs/accessibility-audit.md.
async function seriousViolations(container: HTMLElement) {
  const { violations } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s)`);
}

describe("accessibility of client forms and empty states", () => {
  it("LoginForm has no serious or critical axe violations", async () => {
    const { container } = render(<LoginForm next="/" authError={false} />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it("LoginForm with an auth error has no serious or critical axe violations", async () => {
    const { container } = render(<LoginForm next="/" authError={true} />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it("RegisterForm has no serious or critical axe violations", async () => {
    const { container } = render(<RegisterForm />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it("ForgotPasswordForm has no serious or critical axe violations", async () => {
    const { container } = render(<ForgotPasswordForm />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it("ResetPasswordForm has no serious or critical axe violations", async () => {
    const { container } = render(<ResetPasswordForm />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it("DisplayNameForm has no serious or critical axe violations", async () => {
    const { container } = render(<DisplayNameForm currentName="Ada" />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it("EmailForm has no serious or critical axe violations", async () => {
    const { container } = render(<EmailForm />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it("DeleteAccountForm has no serious or critical axe violations", async () => {
    const { container } = render(<DeleteAccountForm />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it("EmptyState has no serious or critical axe violations", async () => {
    const { container } = render(
      <EmptyState
        heading="Invitations"
        message="You have no pending invitations."
        actionHref="/groups/browse"
        actionLabel="Browse groups"
      />
    );
    expect(await seriousViolations(container)).toEqual([]);
  });
});
