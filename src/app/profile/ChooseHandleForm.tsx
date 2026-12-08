"use client";

import { useActionState } from "react";
import { setMyHandle } from "@/app/profile/actions";
import type { ActionResult } from "@/app/auth/actions";

interface Props {
  initialHandle: string | null;
  /** True when sign-up could not claim the handle the user chose. */
  handleTaken?: boolean;
}

export default function ChooseHandleForm({ initialHandle, handleTaken = false }: Props) {
  const [state, formAction, pending] = useActionState<
    ActionResult | null,
    FormData
  >(setMyHandle, null);

  const fieldErrors =
    state && !state.ok ? state.fieldErrors ?? {} : {};

  return (
    <form action={formAction} className="space-y-3">
      <div>
        <label htmlFor="handle" className="block text-sm text-text-primary mb-1">
          Your @handle
        </label>
        <input
          id="handle"
          name="handle"
          type="text"
          required
          maxLength={20}
          autoComplete="username"
          defaultValue={initialHandle ?? ""}
          aria-describedby={
            fieldErrors.handle ? "handle-hint handle-error" : "handle-hint"
          }
          className="w-full rounded-xl border border-text-secondary bg-secondary px-3 py-2 text-base text-text-primary placeholder:text-text-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
        <p id="handle-hint" className="mt-1 text-sm text-text-secondary">
          3-20 characters: lowercase letters, numbers, or underscores. Starts
          with a letter.
        </p>
        {fieldErrors.handle && (
          <p id="handle-error" className="mt-1 text-sm text-error">
            {fieldErrors.handle}
          </p>
        )}
      </div>

      {handleTaken && !state && (
        <p role="alert" className="text-sm text-error">
          That handle is taken. Choose another.
        </p>
      )}
      {state && !state.ok && !state.fieldErrors && (
        <p role="alert" className="text-sm text-error">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-sm text-text-primary">
          Handle saved.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-full bg-accent px-4 py-2 text-sm text-white font-medium hover:bg-accent-light disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
      >
        {pending ? "Saving…" : "Save handle"}
      </button>
    </form>
  );
}
