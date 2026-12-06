"use client";

import { useState, useTransition } from "react";
import { reviewReport } from "@/app/admin/actions";
import type { ReportTargetType } from "@/lib/validation";

export default function ReviewButtons({
  targetType,
  targetId,
}: {
  targetType: ReportTargetType;
  targetId: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: "suspend" | "restore" | "dismiss") {
    setError(null);
    startTransition(async () => {
      const result = await reviewReport({ targetType, targetId, action });
      if (!result.ok) setError(result.error);
    });
  }

  const btn =
    "min-h-11 rounded-full px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={isPending}
          onClick={() => run("suspend")}
          className={`${btn} bg-reaction-love text-white hover:opacity-90`}
        >
          Remove {targetType}
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => run("restore")}
          className={`${btn} bg-accent text-white hover:bg-accent-light`}
        >
          Restore {targetType}
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => run("dismiss")}
          className={`${btn} bg-secondary text-text-primary hover:bg-accent-light hover:text-white`}
        >
          Dismiss report
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-reaction-love">
          {error}
        </p>
      )}
    </div>
  );
}
