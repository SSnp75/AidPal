"use client";

import { useState, useTransition, type FormEvent } from "react";
import { createPrivateSubgroup } from "@/app/groups/actions";

/**
 * Form for a contributor to create a private subgroup inside this private
 * group. The server action checks membership and contributor status. This
 * form only collects the name and description. On success the action
 * redirects to the new group.
 */
export default function CreateSubgroupForm({
  parentGroupId,
}: {
  parentGroupId: string;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = await createPrivateSubgroup({
        parentGroupId,
        name,
        description,
      });
      if (!r.ok) {
        setError(r.fieldErrors ? Object.values(r.fieldErrors).join(" ") : r.error);
      }
    });
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <h2 className="text-base font-semibold text-text-primary">
        Create a private subgroup
      </h2>
      <p className="mt-1 text-sm text-text-secondary">
        Only members who are contributors can create one.
      </p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block">
          <span className="text-sm text-text-secondary">Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            required
            className="mt-1 min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-base text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>
        <label className="block">
          <span className="text-sm text-text-secondary">Description (optional)</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={1000}
            rows={3}
            className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-base text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>
        {error && <p className="text-xs text-reaction-love">{error}</p>}
        <button
          type="submit"
          disabled={isPending || !name.trim()}
          className="min-h-11 rounded-full bg-accent px-5 text-sm font-medium text-white transition-colors hover:bg-accent-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
        >
          {isPending ? "Creating…" : "Create subgroup"}
        </button>
      </form>
    </section>
  );
}
