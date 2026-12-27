import VideoEmbed from "@/components/VideoEmbed";
import { extractVideoLinks } from "@/lib/video-embed";

/**
 * Play facades for each supported YouTube or Vimeo link in text. Renders nothing
 * when the text has no supported link, so other links stay plain links.
 * Pass postId for a post body, or commentId for a comment.
 */
export default function VideoEmbeds({
  text,
  postId,
  commentId,
}: {
  text: string;
  postId?: string;
  commentId?: string;
}) {
  const links = extractVideoLinks(text);
  if (links.length === 0) return null;

  return (
    <div className="mt-1.5 space-y-2">
      {links.map(({ video, href }) => (
        <VideoEmbed
          key={`${video.provider}:${video.videoId}`}
          video={video}
          href={href}
          postId={postId}
          commentId={commentId}
        />
      ))}
    </div>
  );
}
