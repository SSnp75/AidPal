import { describe, it, expect } from "vitest";
import {
  embedSrc,
  extractVideoEmbeds,
  parseVideoLink,
} from "@/lib/video-embed";

const YT = "dQw4w9WgXcQ"; // 11 characters
const VM = "123456789";

describe("parseVideoLink: accepted links", () => {
  it.each([
    `https://www.youtube.com/watch?v=${YT}`,
    `https://youtube.com/watch?v=${YT}&t=42`,
    `https://m.youtube.com/watch?v=${YT}`,
    `http://www.youtube.com/watch?v=${YT}`,
  ])("accepts YouTube watch link %s", (url) => {
    expect(parseVideoLink(url)).toEqual({ provider: "youtube", videoId: YT });
  });

  it.each([`https://youtu.be/${YT}`, `https://youtu.be/${YT}?si=abc123`])(
    "accepts youtu.be link %s",
    (url) => {
      expect(parseVideoLink(url)).toEqual({ provider: "youtube", videoId: YT });
    }
  );

  it.each([
    `https://www.youtube.com/shorts/${YT}`,
    `https://youtube.com/shorts/${YT}/`,
    `https://www.youtube.com/shorts/${YT}?feature=share`,
  ])("accepts YouTube Shorts link %s", (url) => {
    expect(parseVideoLink(url)).toEqual({ provider: "youtube", videoId: YT });
  });

  it.each([`https://vimeo.com/${VM}`, `https://www.vimeo.com/${VM}/`])(
    "accepts Vimeo link %s",
    (url) => {
      expect(parseVideoLink(url)).toEqual({ provider: "vimeo", videoId: VM });
    }
  );
});

describe("parseVideoLink: rejected links", () => {
  it.each([
    `https://example.com/watch?v=${YT}`,
    `https://youtube.com.evil.com/watch?v=${YT}`,
    `https://evilyoutube.com/watch?v=${YT}`,
    `https://youtube.co/watch?v=${YT}`,
    `https://notyoutu.be/${YT}`,
    `https://youtu.be.evil.com/${YT}`,
    `https://youtube.com@evil.com/watch?v=${YT}`,
    `https://vimeo.com.evil.net/${VM}`,
    `https://evilvimeo.com/${VM}`,
    `https://evil.com/vimeo.com/${VM}`,
  ])("rejects lookalike or other host %s", (url) => {
    expect(parseVideoLink(url)).toBeNull();
  });

  it.each([
    `https://www.youtube.com/watch?v=${YT.slice(0, 10)}`,
    `https://www.youtube.com/watch?v=${YT}X`,
    `https://www.youtube.com/watch?v=dQw4w9WgX!Q`,
    `https://www.youtube.com/watch`,
    `https://www.youtube.com/watch?list=PL123`,
    `https://youtu.be/short`,
    `https://youtu.be/`,
    `https://www.youtube.com/shorts/${YT.slice(0, 10)}`,
    `https://www.youtube.com/embed/${YT}`,
    `https://www.youtube.com/channel/UC123`,
  ])("rejects malformed YouTube link %s", (url) => {
    expect(parseVideoLink(url)).toBeNull();
  });

  it.each([
    `https://vimeo.com/`,
    `https://vimeo.com/123abc`,
    `https://vimeo.com/channels/staffpicks`,
    `https://vimeo.com/${"9".repeat(21)}`,
    `https://vimeo.com/${VM}/extra`,
  ])("rejects malformed Vimeo link %s", (url) => {
    expect(parseVideoLink(url)).toBeNull();
  });

  it.each([
    "javascript:alert(1)",
    `javascript://youtube.com/watch?v=${YT}`,
    `data:text/html,<script>youtu.be/${YT}</script>`,
    "ftp://youtube.com/watch?v=" + YT,
    "not a url",
    "",
  ])("rejects non-http input %s", (url) => {
    expect(parseVideoLink(url)).toBeNull();
  });
});

describe("extractVideoEmbeds", () => {
  it("finds videos in post text and ignores other links", () => {
    const text = `Watch https://youtu.be/${YT}. Also https://example.com and https://vimeo.com/${VM}!`;
    expect(extractVideoEmbeds(text)).toEqual([
      { provider: "youtube", videoId: YT },
      { provider: "vimeo", videoId: VM },
    ]);
  });

  it("returns nothing for text without a supported link", () => {
    expect(extractVideoEmbeds("")).toEqual([]);
    expect(extractVideoEmbeds("no links here")).toEqual([]);
    expect(extractVideoEmbeds("javascript:alert(1)")).toEqual([]);
  });

  it("drops duplicate videos", () => {
    const text = `https://youtu.be/${YT} and https://www.youtube.com/watch?v=${YT}`;
    expect(extractVideoEmbeds(text)).toHaveLength(1);
  });
});

describe("embedSrc", () => {
  it("uses the privacy-enhanced YouTube domain", () => {
    const src = embedSrc({ provider: "youtube", videoId: YT });
    expect(src.startsWith(`https://www.youtube-nocookie.com/embed/${YT}?`)).toBe(true);
  });

  it("uses the Vimeo player with do-not-track", () => {
    const src = embedSrc({ provider: "vimeo", videoId: VM });
    expect(src.startsWith(`https://player.vimeo.com/video/${VM}?`)).toBe(true);
    expect(src).toContain("dnt=1");
  });
});
