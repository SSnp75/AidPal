"use client";

import { useActionState } from "react";
import { setEventCoordinates } from "@/app/events/actions";
import type { ActionResult } from "@/app/auth/actions";

interface Props {
  eventId: string;
  initialLatitude: number | null;
  initialLongitude: number | null;
}

const inputClass =
  "w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const labelClass = "block text-sm font-medium text-text-primary mb-1";

export default function EventCoordinatesForm({
  eventId,
  initialLatitude,
  initialLongitude,
}: Props) {
  const [state, formAction, pending] = useActionState<
    ActionResult | null,
    FormData
  >(setEventCoordinates, null);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="eventId" value={eventId} />
      <p className="text-sm text-text-secondary">
        Optional. Events with a location appear on the events map. Leave both
        fields blank to remove the location.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="event-latitude" className={labelClass}>
            Latitude
          </label>
          <input
            id="event-latitude"
            name="latitude"
            type="number"
            step="any"
            min={-90}
            max={90}
            defaultValue={initialLatitude ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="event-longitude" className={labelClass}>
            Longitude
          </label>
          <input
            id="event-longitude"
            name="longitude"
            type="number"
            step="any"
            min={-180}
            max={180}
            defaultValue={initialLongitude ?? ""}
            className={inputClass}
          />
        </div>
      </div>

      {state && !state.ok && (
        <p role="alert" className="text-sm text-text-secondary">
          {state.error}
        </p>
      )}
      {state && state.ok && state.notice && (
        <p role="status" className="text-sm text-text-secondary">
          {state.notice}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
      >
        {pending ? "Saving…" : "Save map location"}
      </button>
    </form>
  );
}
