"use client";

import { useState, useTransition } from "react";
import {
  liftGroupMemberSuspension,
  setGroupMemberRole,
  suspendGroupMember,
  transferGroupOwnership,
} from "@/app/groups/actions";
import {
  SUSPENSION_DAYS,
  canLiftSuspension,
  canSuspendMember,
  formatSuspendedUntil,
} from "@/lib/suspension";
import type { MemberRole, SuspensionActor } from "@/lib/suspension";

interface Member {
  user_id: string;
  role: string;
  name: string;
}

interface Suspension {
  user_id: string;
  untilLabel: string;
  imposedByViewer: boolean;
}

export default function MembersPanel({
  groupId,
  initialMembers,
  isOwner,
  actor,
  viewerId,
  initialSuspensions,
}: {
  groupId: string;
  initialMembers: Member[];
  isOwner: boolean;
  actor: SuspensionActor;
  viewerId: string | null;
  initialSuspensions: Suspension[];
}) {
  const [members, setMembers] = useState<Member[]>(initialMembers);
  const [suspensions, setSuspensions] = useState<Record<string, Suspension>>(() =>
    Object.fromEntries(initialSuspensions.map((s) => [s.user_id, s]))
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [confirmOwnerId, setConfirmOwnerId] = useState<string | null>(null);

  function changeRole(userId: string, role: "moderator" | "member") {
    setError(null);
    const prev = members;
    setMembers((ms) =>
      ms.map((m) => (m.user_id === userId ? { ...m, role } : m))
    );
    startTransition(async () => {
      const r = await setGroupMemberRole({ groupId, userId, role });
      if (!r.ok) {
        setMembers(prev);
        setError(r.error);
      }
    });
  }

  function makeOwner(userId: string) {
    setError(null);
    setConfirmOwnerId(null);
    startTransition(async () => {
      const r = await transferGroupOwnership({ groupId, newOwnerId: userId });
      if (!r.ok) setError(r.error);
      // On success the server revalidates the page; the new owner/role layout
      // re-renders (this owner becomes a member and loses this panel).
    });
  }

  function suspend(userId: string) {
    setError(null);
    startTransition(async () => {
      const r = await suspendGroupMember({ groupId, userId });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setSuspensions((s) => ({
        ...s,
        [userId]: {
          user_id: userId,
          untilLabel: formatSuspendedUntil(r.suspendedUntil),
          imposedByViewer: true,
        },
      }));
    });
  }

  function lift(userId: string) {
    setError(null);
    startTransition(async () => {
      const r = await liftGroupMemberSuspension({ groupId, userId });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setSuspensions((s) => {
        const next = { ...s };
        delete next[userId];
        return next;
      });
    });
  }

  return (
    <section className="rounded-2xl border border-side-border bg-side-card p-4">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">
        {isOwner ? "Members & roles" : "Members"}
      </h2>
      <ul className="flex flex-col gap-1.5">
        {members.map((m) => {
          const suspension = suspensions[m.user_id];
          const showLift =
            suspension !== undefined &&
            canLiftSuspension(actor, suspension.imposedByViewer);
          const showSuspend =
            suspension === undefined &&
            canSuspendMember(actor, m.role as MemberRole, m.user_id === viewerId);
          return (
            <li key={m.user_id} className="flex flex-col gap-1 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 truncate text-text-primary" title={m.name}>
                  {m.name}
                  <span className="ml-1 text-xs text-text-secondary">
                    ({m.role})
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {isOwner &&
                    (m.role === "owner" ? null : m.role === "moderator" ? (
                      <button
                        type="button"
                        onClick={() => changeRole(m.user_id, "member")}
                        disabled={isPending}
                        className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-text-secondary hover:text-text-primary disabled:opacity-50"
                      >
                        Demote
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => changeRole(m.user_id, "moderator")}
                        disabled={isPending}
                        className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-white hover:bg-accent-light disabled:opacity-50"
                      >
                        Make moderator
                      </button>
                    ))}
                  {showLift && (
                    <button
                      type="button"
                      onClick={() => lift(m.user_id)}
                      disabled={isPending}
                      className="min-h-8 shrink-0 rounded-full bg-accent px-3 py-1 text-xs font-medium text-white hover:bg-accent-light disabled:opacity-50"
                    >
                      Lift suspension
                    </button>
                  )}
                  {showSuspend && (
                    <button
                      type="button"
                      onClick={() => suspend(m.user_id)}
                      disabled={isPending}
                      className="min-h-8 shrink-0 rounded-full border border-border px-3 py-1 text-xs text-text-secondary hover:text-text-primary disabled:opacity-50"
                    >
                      Suspend {SUSPENSION_DAYS} days
                    </button>
                  )}
                </div>
              </div>
              {suspension && (
                <p className="text-xs text-text-secondary">
                  Suspended until {suspension.untilLabel}
                </p>
              )}
              {/* Transfer ownership: owner-only panel, any non-owner member. */}
              {isOwner &&
                m.role !== "owner" &&
                (confirmOwnerId === m.user_id ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary px-2 py-1">
                    <span className="flex-1 text-xs text-text-secondary">
                      Make {m.name} the owner? You become a member.
                    </span>
                    <button
                      type="button"
                      onClick={() => makeOwner(m.user_id)}
                      disabled={isPending}
                      className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-white hover:bg-accent-light disabled:opacity-50"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmOwnerId(null)}
                      disabled={isPending}
                      className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-text-secondary hover:text-text-primary disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmOwnerId(m.user_id)}
                    disabled={isPending}
                    className="self-start text-xs text-text-secondary underline underline-offset-2 hover:text-text-primary disabled:opacity-50"
                  >
                    Make owner
                  </button>
                ))}
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-2 text-xs text-reaction-love">{error}</p>}
    </section>
  );
}
