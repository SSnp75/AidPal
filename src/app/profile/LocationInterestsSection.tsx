"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  clearLocationInterests,
  saveLocationInterests,
} from "@/app/profile/actions";
import type { ActionResult } from "@/app/auth/actions";
import type { Country, GroupCategory, NearbyItem } from "@/lib/privacy-settings";

interface Props {
  country: string | null;
  city: string | null;
  interests: string[];
  countries: Country[];
  categories: GroupCategory[];
  nearby: NearbyItem[];
}

const BUTTON_CLASS =
  "min-h-11 rounded-full bg-accent px-4 py-2 text-sm text-white font-medium hover:bg-accent-light disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card";

const SECONDARY_BUTTON_CLASS =
  "min-h-11 rounded-full border border-border bg-secondary px-4 py-2 text-sm text-text-primary font-medium hover:bg-card disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card";

export default function LocationInterestsSection({
  country,
  city,
  interests,
  countries,
  categories,
  nearby,
}: Props) {
  // Each open of the form gets a new key, so the form state starts fresh.
  const [consentOpen, setConsentOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);

  const countryName = country
    ? countries.find((c) => c.code === country)?.name ?? country
    : null;
  const topicLabels = interests.map(
    (slug) => categories.find((c) => c.slug === slug)?.label ?? slug
  );
  const hasValues = country !== null || city !== null || interests.length > 0;

  function openConsent() {
    setConsentOpen(true);
  }

  function agreeAndOpenForm() {
    setConsentOpen(false);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
  }

  return (
    <section
      aria-labelledby="location-interests-heading"
      className="rounded-xl border border-border bg-card p-6"
    >
      <h2
        id="location-interests-heading"
        className="text-lg font-semibold text-text-primary"
      >
        Location and interests
      </h2>
      <p className="mt-1 text-sm text-text-secondary">Only you can see this.</p>

      {!formOpen && !consentOpen && (
        <>
          <dl className="mt-4 space-y-3 text-sm">
            <div>
              <dt className="text-text-secondary">Country</dt>
              <dd className="text-text-primary">{countryName ?? "Not set"}</dd>
            </div>
            <div>
              <dt className="text-text-secondary">City</dt>
              <dd className="text-text-primary">{city ?? "Not set"}</dd>
            </div>
            <div>
              <dt className="text-text-secondary">Topics</dt>
              <dd className="text-text-primary">
                {topicLabels.length > 0 ? topicLabels.join(", ") : "Not set"}
              </dd>
            </div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={openConsent} className={BUTTON_CLASS}>
              {hasValues ? "Change location and interests" : "Set location and interests"}
            </button>
            {hasValues && <RemoveAllForm />}
          </div>
        </>
      )}

      {consentOpen && (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-text-primary">
            You choose your country and city. AidPal does not read your device&apos;s
            location. Your topics are the ones you pick from the list. AidPal does not
            guess them from what you do.
          </p>
          <p className="text-sm text-text-primary">
            Only you can see your location and topics. AidPal uses them to show events
            and groups near you. Nothing is saved until you press Save.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={agreeAndOpenForm} className={BUTTON_CLASS}>
              Continue
            </button>
            <button
              type="button"
              onClick={() => setConsentOpen(false)}
              className={SECONDARY_BUTTON_CLASS}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {formOpen && (
        <LocationForm
          key={formKey}
          country={country}
          city={city}
          interests={interests}
          countries={countries}
          categories={categories}
          onDone={closeForm}
        />
      )}

      {nearby.length > 0 ? (
        <div className="mt-6">
          <h3 className="text-base font-semibold text-text-primary">Near you</h3>
          <ul className="mt-2 divide-y divide-border">
            {nearby.map((item) => (
              <li key={`${item.item_type}-${item.item_id}`} className="py-2">
                <Link
                  href={
                    item.item_type === "group"
                      ? `/groups/${item.group_id}`
                      : `/events/${item.item_id}`
                  }
                  className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:text-accent-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
                >
                  {item.title}
                </Link>
                <span className="block text-xs text-text-secondary">
                  {item.item_type === "group" ? "Group" : "Event"}
                  {item.city ? ` in ${item.city}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-6 text-sm text-text-secondary">
          {country
            ? "No groups or group events in your country yet."
            : "Set a country to see events and groups near you."}
        </p>
      )}
    </section>
  );
}

function LocationForm({
  country,
  city,
  interests,
  countries,
  categories,
  onDone,
}: {
  country: string | null;
  city: string | null;
  interests: string[];
  countries: Country[];
  categories: GroupCategory[];
  onDone: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    saveLocationInterests,
    null
  );
  const fieldErrors = state && !state.ok ? state.fieldErrors ?? {} : {};

  if (state?.ok) {
    return (
      <div className="mt-4 space-y-3">
        <p role="status" className="text-sm text-text-primary">
          Location and interests saved.
        </p>
        <button type="button" onClick={onDone} className={BUTTON_CLASS}>
          Done
        </button>
      </div>
    );
  }

  return (
    <form action={formAction} className="mt-4 space-y-4">
      <div>
        <label htmlFor="location-country" className="block text-sm text-text-primary mb-1">
          Country
        </label>
        <select
          id="location-country"
          name="country"
          defaultValue={country ?? ""}
          aria-describedby={fieldErrors.country ? "location-country-error" : undefined}
          className="min-h-11 w-full rounded-xl border border-text-secondary bg-secondary px-3 py-2 text-base text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <option value="">No country</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag ? `${c.flag} ` : ""}
              {c.name}
            </option>
          ))}
        </select>
        {fieldErrors.country && (
          <p id="location-country-error" className="mt-1 text-sm text-error">
            {fieldErrors.country}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="location-city" className="block text-sm text-text-primary mb-1">
          City
        </label>
        <input
          id="location-city"
          name="city"
          type="text"
          maxLength={100}
          autoComplete="address-level2"
          defaultValue={city ?? ""}
          aria-describedby={fieldErrors.city ? "location-city-error" : "location-city-hint"}
          className="min-h-11 w-full rounded-xl border border-text-secondary bg-secondary px-3 py-2 text-base text-text-primary placeholder:text-text-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
        <p id="location-city-hint" className="mt-1 text-sm text-text-secondary">
          Optional. Needs a country. Up to 100 characters.
        </p>
        {fieldErrors.city && (
          <p id="location-city-error" className="mt-1 text-sm text-error">
            {fieldErrors.city}
          </p>
        )}
      </div>

      <fieldset
        aria-describedby={fieldErrors.interests ? "location-interests-error" : undefined}
      >
        <legend className="text-sm text-text-primary mb-2">Topics</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {categories.map((c) => (
            <label
              key={c.slug}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm text-text-primary hover:bg-secondary"
            >
              <input
                type="checkbox"
                name="interests"
                value={c.slug}
                defaultChecked={interests.includes(c.slug)}
                className="h-5 w-5 accent-accent focus-visible:ring-2 focus-visible:ring-accent"
              />
              {c.label}
            </label>
          ))}
        </div>
        {fieldErrors.interests && (
          <p id="location-interests-error" className="mt-1 text-sm text-error">
            {fieldErrors.interests}
          </p>
        )}
      </fieldset>

      {state && !state.ok && (
        <p role="alert" className="text-sm text-error">
          {state.error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={pending} className={BUTTON_CLASS}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onDone} className={SECONDARY_BUTTON_CLASS}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function RemoveAllForm() {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    clearLocationInterests,
    null
  );

  return (
    <form action={formAction} className="contents">
      <button type="submit" disabled={pending} className={SECONDARY_BUTTON_CLASS}>
        {pending ? "Removing…" : "Remove all location and interests"}
      </button>
      {state && !state.ok && (
        <p role="alert" className="w-full text-sm text-error">
          {state.error}
        </p>
      )}
    </form>
  );
}
