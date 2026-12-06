"use client";

import { useState, useTransition } from "react";
import { acceptGroupInvite, declineGroupInvite } from "@/app/groups/actions";

export interface PendingInvite {
  id: string;
  groupName: string;
}

interface Props {
  invites: PendingInvite[];
}

export default function InvitationList({ invites }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (invites.length === 0) return null;

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error ?? "Something went wrong. Try again.");
    });
  }

  return (
    <section className="mb-6 rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3">
      <h2 className="text-sm font-semibold text-text-primary">Invitations</h2>

      {error && (
        <p role="alert" className="text-sm text-reaction-love">
          {error}
        </p>
      )}

      <ul className="space-y-3">
        {invites.map((invite) => (
          <li
            key={invite.id}
            className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="text-sm text-text-primary">
              Invited to <strong className="font-semibold">{invite.groupName}</strong>
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(() => acceptGroupInvite({ inviteId: invite.id }))}
                className="rounded-full bg-accent px-4 py-2 text-sm text-white font-medium hover:bg-accent-light disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                Accept
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(() => declineGroupInvite({ inviteId: invite.id }))}
                className="rounded-full bg-secondary px-4 py-2 text-sm text-text-primary hover:bg-accent-light hover:text-white disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                Decline
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
