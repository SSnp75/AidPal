/**
 * Build the Storage object key for a media upload.
 * Convention: group/{groupId}/{postId}/{uuid}.{ext}
 */
export function buildMediaKey(
  groupId: string,
  postId: string,
  fileId: string,
  mimeType: string
): string {
  const ext = mimeToExt(mimeType);
  return `group/${groupId}/${postId}/${fileId}.${ext}`;
}

/**
 * Build the Storage object key for an event cover image.
 * Convention: event/{eventId}/{uuid}.{ext}
 */
export function buildEventCoverKey(
  eventId: string,
  fileId: string,
  mimeType: string
): string {
  const ext = mimeToExt(mimeType);
  return `event/${eventId}/${fileId}.${ext}`;
}

function mimeToExt(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "video/mp4":
      return "mp4";
    case "video/webm":
      return "webm";
    default:
      return "bin";
  }
}
