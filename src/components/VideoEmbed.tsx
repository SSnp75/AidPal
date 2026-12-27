"use client";
import { useCallback, useEffect, useId, useRef } from "react";
import { recordVideoPlay } from "@/app/groups/actions";
import OpenOriginalLink from "@/components/OpenOriginalLink";
import VideoDialog from "@/components/VideoDialog";
import { embedSrc, type VideoRef } from "@/lib/video-embed";
import { startVideo, stopVideo, useActiveVideo } from "@/lib/video-playback";

const PROVIDER_LABEL = { youtube: "YouTube", vimeo: "Vimeo" } as const;

/**
 * Placeholder for one YouTube or Vimeo video. The page renders only this box: the
 * provider name, a play button and the "Open original" link. No iframe and no
 * third-party request happen until the viewer clicks play. That click counts as one
 * play: it calls recordVideoPlay and opens the player in a dialog. Playback does not
 * wait for the tracking call. Only one embed plays at a time, see video-playback.ts.
 * The "Open original" link goes to href, the URL the viewer pasted.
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
  const instanceId = useId();
  const isActive = useActiveVideo() === instanceId;
  const playRef = useRef<HTMLButtonElement>(null);
  const label = PROVIDER_LABEL[video.provider];

  // If this embed unmounts while its video is playing, clear the shared state.
  useEffect(() => () => stopVideo(instanceId), [instanceId]);

  const close = useCallback(() => {
    stopVideo(instanceId);
    // The dialog is still mounted here, so focus returns to the placeholder's play button.
    playRef.current?.focus();
  }, [instanceId]);

  function play() {
    startVideo(instanceId);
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
    <div className="w-full max-w-xl rounded-lg border border-border bg-secondary p-3">
      <p className="mb-2 text-sm font-medium text-text-primary">{label} video</p>
      <button
        ref={playRef}
        type="button"
        onClick={play}
        aria-label={`Play ${label} video`}
        className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-md border border-border bg-card px-4 text-sm font-medium text-text-primary transition-colors hover:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-lg text-white"
        >
          {"\u25B6"}
        </span>
        <span>Play {label} video</span>
      </button>
      <div className="mt-2">
        <OpenOriginalLink href={href} />
      </div>
      {isActive && (
        <VideoDialog label={label} src={embedSrc(video)} href={href} onClose={close} />
      )}
    </div>
  );
}
