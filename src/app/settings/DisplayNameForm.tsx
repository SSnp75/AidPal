"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/app/auth/actions";
import { updateDisplayName } from "./actions";

export default function DisplayNameForm({ currentName }: { currentName: string }) {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    updateDisplayName,
    null
  );

  return (
    <form action={formAction} className="space-y-3">
      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-400">
          {state.error}
        </p>
      )}
      {state?.ok && state.notice && (
        <p role="status" className="text-sm text-teal-300">
          {state.notice}
        </p>
      )}
      <div>
        <label htmlFor="displayName" className="block text-sm text-gray-300 mb-1">
          Display name
        </label>
        <input
          id="displayName"
          name="displayName"
          type="text"
          required
          maxLength={60}
          defaultValue={currentName}
          className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-teal-600 px-4 py-2 text-white font-medium hover:bg-teal-500 disabled:opacity-50 transition-colors"
      >
        {pending ? "Saving…" : "Save display name"}
      </button>
    </form>
  );
}
