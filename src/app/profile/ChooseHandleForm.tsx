"use client";
import { useActionState, useState } from "react";
import { setMyHandle } from "@/app/profile/actions";
import type { ActionResult } from "@/app/auth/actions";
import { normalizeHandle } from "@/lib/validation";

interface Props {
  initialHandle: string | null;
  /** True when sign-up could not claim the handle the user chose. */
  handleTaken?: boolean;
}

const TAKEN_MESSAGE = "That handle is taken. Choose another.";

const INPUT_CLASS =
  "mt-1 min-h-11 w-full rounded-xl border border-text-secondary bg-secondary px-3 py-2 text-base text-text-primary placeholder:text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const BUTTON_CLASS =
  "min-h-11 w-full rounded-full bg-accent px-5 py-2 text-sm font-medium text-white hover:bg-accent-light disabled:opacity-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto";

export default function ChooseHandleForm({ initialHandle, handleTaken = false }: Props) {
  const [state, formAction, pending] = useActionState<
    ActionResult | null,
    FormData
  >(setMyHandle, null);
  const [handle, setHandle] = useState(initialHandle ?? "");

  // The server error for this field: validation errors, a failed save, or the
  // "taken" flag from sign-up. All of them show next to the handle input.
  const errorMessage =
    state && !state.ok
      ? state.fieldErrors?.handle ?? state.error
      : handleTaken && !state
        ? TAKEN_MESSAGE
        : null;

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="handle" className="block text-sm font-medium text-text-primary">
          Handle
        </label>
        <input
          id="handle"
          name="handle"
          type="text"
          required
          maxLength={20}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          aria-invalid={errorMessage ? true : undefined}
          aria-describedby={
            errorMessage
              ? "handle-hint handle-preview handle-error"
              : "handle-hint handle-preview"
          }
          className={INPUT_CLASS}
        />
        <p id="handle-hint" className="mt-1 text-sm text-text-secondary">
          3 to 20 characters: lowercase letters, numbers, or underscores. Must
          start with a letter. Your handle is shown on your profile and
          invitations.
        </p>
        <p id="handle-preview" className="mt-2 text-sm text-text-primary">
          Shown as{" "}
          <span className="font-semibold">
            @{normalizeHandle(handle) || "handle"}
          </span>
        </p>
        {errorMessage && (
          <p id="handle-error" className="mt-1 flex items-start gap-2 text-sm text-error">
            <span
              aria-hidden="true"
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-error text-xs font-bold text-white"
            >
              !
            </span>
            <span>{errorMessage}</span>
          </p>
        )}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="submit" disabled={pending} className={BUTTON_CLASS}>
          {pending ? "Saving…" : "Save handle"}
        </button>
        {state?.ok && (
          <p role="status" className="text-sm text-text-primary">
            Saved.
          </p>
        )}
      </div>
    </form>
  );
}
