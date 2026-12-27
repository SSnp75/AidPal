// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import VideoEmbed from "@/components/VideoEmbed";
import { recordVideoPlay } from "@/app/groups/actions";

vi.mock("@/app/groups/actions", () => ({
  recordVideoPlay: vi.fn(() => Promise.resolve()),
}));

const YT = "dQw4w9WgXcQ";
const VM = "123456789";
const POST_ID = "3f6c1b9e-2d4a-4b8e-9c1a-7e5f0d2b8a11";
const YT_HREF = `https://youtu.be/${YT}`;
const VM_HREF = `https://vimeo.com/${VM}`;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("VideoEmbed placeholder", () => {
  it("renders no iframe and makes no third-party request before play", () => {
    const { container } = render(
      <VideoEmbed
        video={{ provider: "youtube", videoId: YT }}
        href={YT_HREF}
        postId={POST_ID}
      />
    );

    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("[src]")).toBeNull();
    expect(screen.getByText("YouTube video")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Play YouTube video" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open original/ })).toBeTruthy();
    expect(recordVideoPlay).not.toHaveBeenCalled();
  });
});

describe("VideoEmbed play", () => {
  it("opens a dialog with the player and records one play", () => {
    render(
      <VideoEmbed
        video={{ provider: "vimeo", videoId: VM }}
        href={VM_HREF}
        postId={POST_ID}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Play Vimeo video" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe("Vimeo video player");
    expect(screen.getByRole("button", { name: "Close video" })).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: /Open original/ }).getAttribute("href")).toBe(
      VM_HREF
    );

    const iframe = dialog.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute("src")).toContain(`player.vimeo.com/video/${VM}`);
    expect(iframe?.getAttribute("sandbox")).toBe(
      "allow-scripts allow-same-origin allow-popups"
    );
    expect(iframe?.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");

    expect(recordVideoPlay).toHaveBeenCalledTimes(1);
    expect(recordVideoPlay).toHaveBeenCalledWith({
      provider: "vimeo",
      videoId: VM,
      postId: POST_ID,
      commentId: null,
    });
  });

  it("replaces the playing video when a second one starts", () => {
    const { container } = render(
      <>
        <VideoEmbed video={{ provider: "youtube", videoId: YT }} href={YT_HREF} postId={POST_ID} />
        <VideoEmbed video={{ provider: "vimeo", videoId: VM }} href={VM_HREF} postId={POST_ID} />
      </>
    );

    fireEvent.click(screen.getByRole("button", { name: "Play YouTube video" }));
    fireEvent.click(screen.getByRole("button", { name: "Play Vimeo video" }));

    const iframes = container.ownerDocument.querySelectorAll("iframe");
    expect(iframes).toHaveLength(1);
    expect(iframes[0].getAttribute("src")).toContain(`player.vimeo.com/video/${VM}`);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(recordVideoPlay).toHaveBeenCalledTimes(2);
  });

  it("closes on Escape and returns focus to the play button", () => {
    render(
      <VideoEmbed video={{ provider: "youtube", videoId: YT }} href={YT_HREF} postId={POST_ID} />
    );
    const play = screen.getByRole("button", { name: "Play YouTube video" });

    fireEvent.click(play);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.activeElement).toBe(play);
  });
});
