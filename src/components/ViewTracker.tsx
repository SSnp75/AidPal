"use client";

import { useEffect } from "react";
import { recordPostViews } from "@/app/groups/actions";

/**
 * Records one view per signed-in viewer for each post that rendered.
 * Renders nothing. The server action ignores anonymous viewers.
 */
export default function ViewTracker({ postIds }: { postIds: string[] }) {
  const idsKey = postIds.join(",");

  useEffect(() => {
    const ids = idsKey ? idsKey.split(",") : [];
    if (ids.length === 0) return;
    void recordPostViews(ids);
  }, [idsKey]);

  return null;
}
