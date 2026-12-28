"use client";
import { useActionState, useState, type ReactNode } from "react";
import { upsertProfile } from "@/app/profile/actions";
import type { ActionResult } from "@/app/auth/actions";

interface Props {
  initial: { displayName: string; bio: string; avatarUrl: string };
}

const DISPLAY_NAME_MAX = 60;
const BIO_MAX = 500;

const SECTION_CLASS = "rounded-xl border border-border bg-card p-6";
const LABEL_CLASS = "block text-sm font-medium text-text-primary";
const INPUT_CLASS =
  "mt-1 min-h-11 w-full rounded-xl border border-text-secondary bg-secondary px-3 py-2 text-base text-text-primary placeholder:text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const BUTTON_CLASS =
  "min-h-11 w-full rounded-full bg-accent px-5 py-2 text-sm font-medium text-white hover:bg-accent-light disabled:opacity-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto";

export default function ProfileEditForm({ initial }: Props) {
  const [state, formAction, pending] = useActionState<
    ActionResult | null,
    FormData
  >(upsertProfile, null);
  const [displayName, setDisplayName] = useState(initial.displayName);
  const [bio, setBio] = useState(initial.bio);
  const [avatarUrl, setAvatarUrl] = useState(initial.avatarUrl);

  const fieldErrors =
    state && !state.ok ? state.fieldErrors ?? {} : {};
  const generalError =
    state && !state.ok && !state.fieldErrors ? state.error : null;

  return (
    <section aria-labelledby="details-heading" className={SECTION_CLASS}>
      <h2 id="details-heading" className="text-lg font-semibold text-text-primary">
        Your details
      </h2>
      <form action={formAction} className="mt-4 space-y-5">
        <div>
          <label htmlFor="displayName" className={LABEL_CLASS}>
            Display name
          </label>
          <input
            id="displayName"
            name="displayName"
            type="text"
            required
            maxLength={DISPLAY_NAME_MAX}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            aria-invalid={fieldErrors.displayName ? true : undefined}
            aria-describedby={idList(
              "displayName-hint",
              "displayName-count",
              fieldErrors.displayName && "displayName-error"
            )}
            className={INPUT_CLASS}
          />
          <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-sm text-text-secondary">
            <p id="displayName-hint">Required. Up to 60 characters.</p>
            <p id="displayName-count">
              {displayName.length} of {DISPLAY_NAME_MAX} characters
            </p>
          </div>
          {fieldErrors.displayName && (
            <FieldError id="displayName-error">
              {fieldErrors.displayName}
            </FieldError>
          )}
        </div>

        <div>
          <label htmlFor="bio" className={LABEL_CLASS}>
            Bio
          </label>
          <textarea
            id="bio"
            name="bio"
            rows={4}
            maxLength={BIO_MAX}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            aria-invalid={fieldErrors.bio ? true : undefined}
            aria-describedby={idList(
              "bio-hint",
              "bio-count",
              fieldErrors.bio && "bio-error"
            )}
            className={INPUT_CLASS}
          />
          <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-sm text-text-secondary">
            <p id="bio-hint">Optional. Up to 500 characters, shown on your profile.</p>
            <p id="bio-count">
              {bio.length} of {BIO_MAX} characters
            </p>
          </div>
          {fieldErrors.bio && (
            <FieldError id="bio-error">{fieldErrors.bio}</FieldError>
          )}
        </div>

        <div>
          <label htmlFor="avatarUrl" className={LABEL_CLASS}>
            Avatar URL
          </label>
          <input
            id="avatarUrl"
            name="avatarUrl"
            type="url"
            maxLength={2048}
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://example.com/photo.jpg"
            aria-invalid={fieldErrors.avatarUrl ? true : undefined}
            aria-describedby={idList(
              "avatar-hint",
              fieldErrors.avatarUrl && "avatar-error"
            )}
            className={INPUT_CLASS}
          />
          <p id="avatar-hint" className="mt-1 text-sm text-text-secondary">
            Optional. Paste a link to a picture that starts with https://.
          </p>
          {fieldErrors.avatarUrl && (
            <FieldError id="avatar-error">{fieldErrors.avatarUrl}</FieldError>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button type="submit" disabled={pending} className={BUTTON_CLASS}>
            {pending ? "Saving…" : "Save details"}
          </button>
          {state?.ok && (
            <p role="status" className="text-sm text-text-primary">
              Saved.
            </p>
          )}
          {generalError && (
            <FieldError id="details-error">{generalError}</FieldError>
          )}
        </div>
      </form>
    </section>
  );
}

/** Joins the ids that describe a field. Empty values are skipped. */
function idList(...ids: (string | false | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(" ") || undefined;
}

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-1 flex items-start gap-2 text-sm text-error">
      <span
        aria-hidden="true"
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-error text-xs font-bold text-white"
      >
        !
      </span>
      <span>{children}</span>
    </p>
  );
}