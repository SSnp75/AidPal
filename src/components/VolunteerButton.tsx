"use client";

import { useId, useState, useTransition } from "react";
import {
  volunteerForEvent,
  withdrawVolunteer,
} from "@/app/events/actions";
import { VOLUNTEER_HOUR_CHOICES } from "@/lib/validation";

interface Props {
  eventId: string;
  initialVolunteering: boolean;
  /** The viewer's pledged hours. Used as the select's starting value. */
  initialHours: number;
}

const btnBase =
  "inline-flex items-center justify-center rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:cursor-default disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card";

const selectClass =
  "rounded-lg border border-border bg-card px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export default function VolunteerButton({
  eventId,
  initialVolunteering,
  initialHours,
}: Props) {
  const hoursId = useId();
  const [volunteering, setVolunteering] = useState(initialVolunteering);
  const [hours, setHours] = useState(initialHours);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function onClick() {
    if (isPending) return;

    const prev = volunteering;
    setError(null);
    // Optimistic flip.
    setVolunteering(!prev);

    startTransition(async () => {
      const r = prev
        ? await withdrawVolunteer({ eventId })
        : await volunteerForEvent({ eventId, hours });
      if (r.ok) {
        setVolunteering(r.volunteering);
      } else {
        setVolunteering(prev);
        setError(r.error);
      }
    });
  }

  function onUpdateHours() {
    if (isPending) return;

    setError(null);
    startTransition(async () => {
      const r = await volunteerForEvent({ eventId, hours });
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <label htmlFor={hoursId} className="text-sm text-text-secondary">
        Hours
      </label>
      <select
        id={hoursId}
        value={hours}
        onChange={(e) => setHours(Number(e.target.value))}
        disabled={isPending}
        className={selectClass}
      >
        {VOLUNTEER_HOUR_CHOICES.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={onClick}
        disabled={isPending}
        aria-pressed={volunteering}
        className={`${btnBase} ${
          volunteering
            ? "border border-border bg-side-card text-text-secondary hover:text-text-primary"
            : "bg-accent text-white hover:opacity-90"
        }`}
      >
        {volunteering ? "Withdraw" : "Volunteer"}
      </button>
      {volunteering && (
        <button
          type="button"
          onClick={onUpdateHours}
          disabled={isPending}
          className={`${btnBase} bg-accent text-white hover:opacity-90`}
        >
          Update hours
        </button>
      )}
      {error && (
        <p role="alert" className="w-full text-right text-sm text-reaction-love">
          {error}
        </p>
      )}
    </div>
  );
}
