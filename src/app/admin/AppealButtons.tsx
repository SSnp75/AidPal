"use client";

import { useState, useTransition } from "react";
import { decideAppeal } from "@/app/admin/actions";
import type { AppealDecision } from "@/lib/appeals";

export default function AppealButtons({ appealId }: { appealId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(decision: AppealDecision) {
    setError(null);
    startTransition(async () => {
      const result = await decideAppeal({ appealId, decision });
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
          onClick={() => run("accept")}
          className={`${btn} bg-accent text-white hover:bg-accent-light`}
        >
          Accept appeal
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => run("deny")}
          className={`${btn} bg-reaction-love text-white hover:opacity-90`}
        >
          Deny appeal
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
