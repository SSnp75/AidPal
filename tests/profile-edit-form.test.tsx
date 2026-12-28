// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ProfileEditForm from "@/app/profile/edit/ProfileEditForm";
import ChooseHandleForm from "@/app/profile/ChooseHandleForm";
import { setMyHandle, upsertProfile } from "@/app/profile/actions";

vi.mock("@/app/profile/actions", () => ({
  upsertProfile: vi.fn(),
  setMyHandle: vi.fn(),
}));

/** Text of every element named in aria-describedby, joined in order. */
function describedText(el: HTMLElement): string {
  return (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
}

const initial = { displayName: "Ada", bio: "", avatarUrl: "" };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  vi.mocked(upsertProfile).mockResolvedValue({ ok: true });
  vi.mocked(setMyHandle).mockResolvedValue({ ok: true });
});

describe("ProfileEditForm", () => {
  it("labels each field with an accessible name", () => {
    render(<ProfileEditForm initial={initial} />);
    expect(screen.getByRole("textbox", { name: "Display name" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Bio" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Avatar URL" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save details" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 2, name: "Your details" })
    ).toBeTruthy();
  });

  it("renders the hint under each field", () => {
    render(<ProfileEditForm initial={initial} />);
    expect(screen.getByText("Required. Up to 60 characters.")).toBeTruthy();
    expect(
      screen.getByText("Optional. Up to 500 characters, shown on your profile.")
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Optional. Paste a link to a picture that starts with https://."
      )
    ).toBeTruthy();
    const name = screen.getByRole("textbox", { name: "Display name" });
    expect(describedText(name)).toContain("Required. Up to 60 characters.");
  });

  it("shows a live character count for display name and bio", () => {
    render(<ProfileEditForm initial={initial} />);
    expect(screen.getByText("3 of 60 characters")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Bio" }), {
      target: { value: "Hello" },
    });
    expect(screen.getByText("5 of 500 characters")).toBeTruthy();
  });

  it("shows a server field error next to its field and sets aria-invalid", async () => {
    vi.mocked(upsertProfile).mockResolvedValue({
      ok: false,
      error: "Please fix the errors below.",
      fieldErrors: { avatarUrl: "Enter a valid http(s) URL for avatar." },
    });
    render(<ProfileEditForm initial={initial} />);
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    const message = await screen.findByText("Enter a valid http(s) URL for avatar.");
    const avatar = screen.getByRole("textbox", { name: "Avatar URL" });
    expect(avatar.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(avatar)).toContain("Enter a valid http(s) URL for avatar.");
    expect(message.closest("p")?.id).toBe("avatar-error");
    expect(
      screen.getByRole("textbox", { name: "Display name" }).getAttribute("aria-invalid")
    ).toBeNull();
  });

  it("shows Saved. next to the button after a successful save", async () => {
    render(<ProfileEditForm initial={initial} />);
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    const status = await screen.findByRole("status");
    expect(status.textContent).toBe("Saved.");
  });
});

describe("ChooseHandleForm", () => {
  it("labels the handle field and shows its hint", () => {
    render(<ChooseHandleForm initialHandle={null} />);
    const handle = screen.getByRole("textbox", { name: "Handle" });
    expect(describedText(handle)).toContain(
      "3 to 20 characters: lowercase letters, numbers, or underscores. Must start with a letter. Your handle is shown on your profile and invitations."
    );
    expect(screen.getByRole("button", { name: "Save handle" })).toBeTruthy();
  });

  it("updates the @handle preview as the user types", () => {
    render(<ChooseHandleForm initialHandle={null} />);
    expect(screen.getByText("@handle")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Handle" }), {
      target: { value: "Alice_1" },
    });
    expect(screen.getByText("@alice_1")).toBeTruthy();
  });

  it("shows a server error next to the handle field and sets aria-invalid", async () => {
    vi.mocked(setMyHandle).mockResolvedValue({
      ok: false,
      error: "That handle is taken. Choose another.",
    });
    render(<ChooseHandleForm initialHandle="alice" />);
    fireEvent.click(screen.getByRole("button", { name: "Save handle" }));

    await screen.findByText("That handle is taken. Choose another.");
    const handle = screen.getByRole("textbox", { name: "Handle" });
    expect(handle.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(handle)).toContain("That handle is taken. Choose another.");
  });
});
