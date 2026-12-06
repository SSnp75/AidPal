"use client";

import { useId, useState, useTransition } from "react";
import type { FormEvent } from "react";
import { pledgeToPlace, withdrawPledge } from "@/app/friend-of/actions";

export interface PlaceOption {
  id: string;
  kind: "country" | "city";
  name: string;
  country_code: string;
}

const inputClass =
  "w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:w-auto sm:min-w-72";

const btnClass =
  "rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white transition-colors hover:opacity-90 disabled:cursor-default disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card";

const subtleBtnClass =
  "rounded-lg border border-border bg-side-card px-3 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary disabled:cursor-default disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card";

export default function PledgeForm({ places }: { places: PlaceOption[] }) {
  const selectId = useId();
  const [placeId, setPlaceId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const countries = places.filter((p) => p.kind === "country");
  const cities = places.filter((p) => p.kind === "city");

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isPending || !placeId) return;
    setError(null);
    startTransition(async () => {
      const r = await pledgeToPlace(placeId);
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={selectId} className="text-sm text-text-secondary">
          Choose a country or city
        </label>
        <select
          id={selectId}
          value={placeId}
          onChange={(e) => setPlaceId(e.target.value)}
          disabled={isPending}
          className={inputClass}
        >
          <option value="">Select a place</option>
          <optgroup label="Countries">
            {countries.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Cities">
            {cities.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}, {p.country_code}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      <button
        type="submit"
        disabled={isPending || !placeId}
        className={btnClass}
      >
        Pledge
      </button>
      {error && (
        <p role="alert" className="text-sm text-reaction-love">
          {error}
        </p>
      )}
    </form>
  );
}

export function WithdrawPledgeButton({ placeId }: { placeId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function onClick() {
    if (isPending) return;
    setError(null);
    startTransition(async () => {
      const r = await withdrawPledge(placeId);
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={isPending}
        className={subtleBtnClass}
      >
        Withdraw
      </button>
      {error && (
        <p role="alert" className="text-sm text-reaction-love">
          {error}
        </p>
      )}
    </div>
  );
}
