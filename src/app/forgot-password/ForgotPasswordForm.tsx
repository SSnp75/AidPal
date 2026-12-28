"use client";

import { useActionState } from "react";
import Link from "next/link";
import { requestPasswordReset, type ActionResult } from "@/app/auth/actions";

export default function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState<
    ActionResult | null,
    FormData
  >(requestPasswordReset, null);

  const notice = state?.ok === true ? state.notice : undefined;

  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold text-teal-400 mb-6">Reset password</h1>

      {notice ? (
        <div
          role="alert"
          className="rounded border border-teal-700/40 bg-teal-950/30 p-4 text-teal-200"
        >
          {notice}
        </div>
      ) : (
        <form action={formAction} className="space-y-4">
          {state && !state.ok && (
            <p role="alert" className="text-red-400 text-sm">
              {state.error}
            </p>
          )}

          <div>
            <label htmlFor="email" className="block text-sm text-gray-300 mb-1">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
            />
          </div>

          <button
            type="submit"
            disabled={pending}
            className="w-full rounded bg-teal-600 px-4 py-2 text-white font-medium hover:bg-teal-500 disabled:opacity-50 transition-colors"
          >
            {pending ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}

      <p className="mt-4 text-sm text-gray-400">
        Remembered it?{" "}
        <Link href="/login" className="text-teal-400 hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
