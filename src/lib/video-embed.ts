import { linkify } from "@/lib/linkify";

/**
 * Finds YouTube and Vimeo video links in text. Only the video id is kept, and
 * the iframe URL is built from that id, so the raw pasted URL never reaches an
 * iframe. Any other host, or an id that does not match the provider's format,
 * returns null and the link stays a plain link.
 */

export type VideoProvider = "youtube" | "vimeo";

export type VideoRef = { provider: VideoProvider; videoId: string };

// YouTube ids are always 11 characters from the URL-safe base64 alphabet.
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
// Vimeo ids are numeric. The length cap rejects absurdly long digit runs.
const VIMEO_ID = /^[0-9]{1,20}$/;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
]);
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com"]);

export function isVideoProvider(value: unknown): value is VideoProvider {
  return value === "youtube" || value === "vimeo";
}

export function isValidVideoId(provider: VideoProvider, videoId: string): boolean {
  return provider === "youtube" ? YOUTUBE_ID.test(videoId) : VIMEO_ID.test(videoId);
}

function youtubeRef(videoId: string | null | undefined): VideoRef | null {
  return videoId && YOUTUBE_ID.test(videoId) ? { provider: "youtube", videoId } : null;
}

/** Parses one URL. Returns null unless it is a supported YouTube or Vimeo link. */
export function parseVideoLink(raw: string): VideoRef | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase();
  if (host === "youtu.be") {
    return youtubeRef(url.pathname.match(/^\/([^/]+)\/?$/)?.[1]);
  }
  if (YOUTUBE_HOSTS.has(host)) {
    if (url.pathname === "/watch") {
      return youtubeRef(url.searchParams.get("v"));
    }
    return youtubeRef(url.pathname.match(/^\/shorts\/([^/]+)\/?$/)?.[1]);
  }
  if (VIMEO_HOSTS.has(host)) {
    const id = url.pathname.match(/^\/(\d+)\/?$/)?.[1];
    return id && VIMEO_ID.test(id) ? { provider: "vimeo", videoId: id } : null;
  }
  return null;
}

export type VideoLink = { video: VideoRef; href: string };

/**
 * Returns the supported videos linked in text, in order, without duplicates.
 * Each video keeps the URL as the user wrote it, after validation. Text that is
 * not an http(s) link is ignored.
 */
export function extractVideoLinks(text: string): VideoLink[] {
  const seen = new Set<string>();
  const links: VideoLink[] = [];
  for (const seg of linkify(text)) {
    if (seg.type !== "link") continue;
    const video = parseVideoLink(seg.href);
    if (!video) continue;
    const key = `${video.provider}:${video.videoId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ video, href: seg.href });
  }
  return links;
}

/** Returns the supported videos linked in text, in order, without duplicates. */
export function extractVideoEmbeds(text: string): VideoRef[] {
  return extractVideoLinks(text).map((link) => link.video);
}

/**
 * Iframe URL for a validated video. YouTube uses the privacy-enhanced
 * youtube-nocookie.com domain. Vimeo gets dnt=1 (do not track).
 * Only call this with a VideoRef from parseVideoLink or extractVideoEmbeds.
 */
export function embedSrc(video: VideoRef): string {
  if (video.provider === "youtube") {
    return `https://www.youtube-nocookie.com/embed/${video.videoId}?autoplay=1&playsinline=1`;
  }
  return `https://player.vimeo.com/video/${video.videoId}?dnt=1&autoplay=1`;
}
