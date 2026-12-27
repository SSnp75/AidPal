import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import OpenOriginalLink from "@/components/OpenOriginalLink";
import { extractVideoLinks } from "@/lib/video-embed";

const YT = "dQw4w9WgXcQ";

function renderAnchor(href: string): string {
  const html = renderToStaticMarkup(createElement(OpenOriginalLink, { href }));
  const tag = html.match(/<a\b[^>]*>/)?.[0];
  if (!tag) throw new Error("no anchor rendered");
  return tag;
}

describe("OpenOriginalLink", () => {
  it("opens the original URL in a new tab with noopener noreferrer", () => {
    const tag = renderAnchor(`https://youtu.be/${YT}`);
    expect(tag).toContain('target="_blank"');
    expect(tag).toContain('rel="noopener noreferrer"');
    expect(tag).toContain(`href="https://youtu.be/${YT}"`);
  });

  it("renders the visible text 'Open original'", () => {
    const html = renderToStaticMarkup(
      createElement(OpenOriginalLink, { href: `https://vimeo.com/123456789` })
    );
    expect(html).toContain("Open original");
    expect(html.startsWith("<a ")).toBe(true);
  });
});

describe("extractVideoLinks", () => {
  it("keeps the URL as the user pasted it", () => {
    const pasted = `https://www.youtube.com/shorts/${YT}?feature=share`;
    expect(extractVideoLinks(`see ${pasted}`)).toEqual([
      { video: { provider: "youtube", videoId: YT }, href: pasted },
    ]);
  });
});
