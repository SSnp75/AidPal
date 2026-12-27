"use client";
import { useState } from "react";
import { recordVideoPlay } from "@/app/groups/actions";
import OpenOriginalLink from "@/components/OpenOriginalLink";
import { embedSrc, type VideoRef } from "@/lib/video-embed";

const PROVIDER_LABEL = { youtube: "YouTube", vimeo: "Vimeo" } as const;

// The players need scripts and their own origin. allow-same-origin does not give the
// frame access to AidPal, because the frame's origin is youtube-nocookie.com or
// player.vimeo.com. No forms, no top navigation.
const SANDBOX = "allow-scripts allow-same-origin allow-popups";

/**
 * Play facade for one YouTube or Vimeo video. The iframe is not mounted until the
 * viewer clicks play. That click counts as one play: it calls recordVideoPlay and
 * then mounts the player. Playback does not wait for the tracking call.
 * The "Open original" link under the player goes to href, the URL the viewer pasted.
 */
export default function VideoEmbed({
  video,
  href,
  postId,
  commentId,
}: {
  video: VideoRef;
  href: string;
  postId?: string;
  commentId?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const label = PROVIDER_LABEL[video.provider];

  function play() {
    setPlaying(true);
    if (!postId && !commentId) return;
    recordVideoPlay({
      provider: video.provider,
      videoId: video.videoId,
      postId: postId ?? null,
      commentId: commentId ?? null,
    }).catch(() => {
      // Tracking is best effort. The error is logged on the server.
    });
  }

  return (
    <>
      <div className="aspect-video w-full max-w-xl overflow-hidden rounded-lg border border-border bg-secondary">
        {playing ? (
          <iframe
            src={embedSrc(video)}
            title={`${label} video player`}
            sandbox={SANDBOX}
            referrerPolicy="strict-origin-when-cross-origin"
            loading="lazy"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={play}
            aria-label={`Play ${label} video`}
            className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-sm font-medium text-text-primary transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-lg text-white"
            >
              {"\u25B6"}
            </span>
            <span>Play {label} video</span>
          </button>
        )}
      </div>
      <OpenOriginalLink href={href} />
    </>
  );
}
