"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/app/auth/actions";
import { isDeleteConfirmation } from "@/lib/account";
import { deleteMyAccount } from "./actions";

export default function DeleteAccountForm() {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    deleteMyAccount,
    null
  );
  const [confirmText, setConfirmText] = useState("");
  const canDelete = isDeleteConfirmation(confirmText);

  return (
    <form action={formAction} className="space-y-3">
      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-400">
          {state.error}
        </p>
      )}
      <div>
        <label htmlFor="confirm" className="block text-sm text-gray-300 mb-1">
          Type DELETE to confirm
        </label>
        <input
          id="confirm"
          name="confirm"
          type="text"
          autoComplete="off"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
        />
      </div>
      <button
        type="submit"
        disabled={!canDelete || pending}
        className="rounded bg-red-700 px-4 py-2 text-white font-medium hover:bg-red-600 disabled:opacity-50 transition-colors"
      >
        {pending ? "Deleting…" : "Delete my account"}
      </button>
    </form>
  );
}
