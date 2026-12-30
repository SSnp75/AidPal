"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/app/auth/actions";
import type { ReportTargetType } from "@/lib/validation";
import { submitAppeal } from "./actions";

export default function AppealForm({
  targetType,
  targetId,
}: {
  targetType: ReportTargetType;
  targetId: string;
}) {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    submitAppeal,
    null
  );
  const fieldId = `appeal-reason-${targetId}`;

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="targetType" value={targetType} />
      <input type="hidden" name="targetId" value={targetId} />
      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-400">
          {state.error}
        </p>
      )}
      <div>
        <label htmlFor={fieldId} className="mb-1 block text-sm text-gray-300">
          Why should this be restored?
        </label>
        <textarea
          id={fieldId}
          name="reason"
          required
          maxLength={1000}
          rows={3}
          className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-teal-600 px-4 py-2 font-medium text-white transition-colors hover:bg-teal-500 disabled:opacity-50"
      >
        Send appeal
      </button>
    </form>
  );
}
