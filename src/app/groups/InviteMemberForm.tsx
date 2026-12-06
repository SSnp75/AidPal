"use client";

import { useActionState, useRef } from "react";
import { inviteToGroup } from "@/app/groups/actions";
import type { ActionResult } from "@/app/auth/actions";

interface Props {
  groupId: string;
}

export default function InviteMemberForm({ groupId }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<
    ActionResult | null,
    FormData
  >(async (_prev, formData) => {
    const result = await inviteToGroup({
      groupId,
      email: String(formData.get("email") ?? ""),
    });
    if (result.ok) {
      formRef.current?.reset();
    }
    return result;
  }, null);

  return (
    <form
      ref={formRef}
      action={formAction}
      className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3"
    >
      <h2 className="text-sm font-semibold text-text-primary">Invite a member</h2>
      <p className="text-sm text-text-secondary">
        Enter their email. The invite shows on their Groups page once their account is ready.
      </p>

      {state && !state.ok && (
        <p role="alert" className="text-sm text-reaction-love">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-sm text-text-secondary">
          {state.notice ?? "Invite sent."}
        </p>
      )}

      <div>
        <label htmlFor="invite-email" className="block text-sm text-text-secondary mb-1">
          Email
        </label>
        <input
          id="invite-email"
          name="email"
          type="email"
          required
          autoComplete="off"
          className="w-full rounded-xl border border-border bg-secondary px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-accent px-5 py-2 text-sm text-white font-medium hover:bg-accent-light disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
      >
        {pending ? "Sending…" : "Send invite"}
      </button>
    </form>
  );
}
