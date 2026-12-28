"use client";

import { useActionState } from "react";
import { updatePassword, type ActionResult } from "@/app/auth/actions";

export default function ResetPasswordForm() {
  const [state, formAction, pending] = useActionState<
    ActionResult | null,
    FormData
  >(updatePassword, null);

  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold text-teal-400 mb-6">Set a new password</h1>

      <form action={formAction} className="space-y-4">
        {state && !state.ok && (
          <p role="alert" className="text-red-400 text-sm">
            {state.error}
          </p>
        )}

        <div>
          <label htmlFor="password" className="block text-sm text-gray-300 mb-1">
            New password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
          />
        </div>

        <div>
          <label
            htmlFor="confirmPassword"
            className="block text-sm text-gray-300 mb-1"
          >
            Confirm new password
          </label>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
          />
        </div>

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded bg-teal-600 px-4 py-2 text-white font-medium hover:bg-teal-500 disabled:opacity-50 transition-colors"
        >
          {pending ? "Saving…" : "Set new password"}
        </button>
      </form>
    </div>
  );
}
