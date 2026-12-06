"use client";

import { useActionState, useId, useState } from "react";
import { reportContent } from "@/app/reports/actions";
import { REPORT_REASONS, type ReportReason, type ReportTargetType } from "@/lib/validation";
import type { ActionResult } from "@/app/auth/actions";

const REASON_LABELS: Record<ReportReason, string> = {
  spam: "Spam",
  harassment: "Harassment",
  hate: "Hate",
  violence: "Violence",
  unsafe: "Unsafe",
  other: "Other",
};

const TARGET_LABELS: Record<ReportTargetType, string> = {
  post: "post",
  comment: "comment",
  event: "event",
};

const inputClass =
  "w-full rounded-xl border border-border bg-secondary px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export default function ReportButton({
  targetType,
  targetId,
}: {
  targetType: ReportTargetType;
  targetId: string;
}) {
  const [open, setOpen] = useState(false);
  const formId = useId();
  const reasonId = `${formId}-reason`;
  const detailsId = `${formId}-details`;
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    (_prev, formData) =>
      reportContent({
        targetType,
        targetId,
        reason: String(formData.get("reason") ?? ""),
        details: String(formData.get("details") ?? ""),
      }),
    null
  );

  return (
    <div className="mt-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={formId}
        onClick={() => setOpen((o) => !o)}
        className="min-h-11 rounded-lg px-2 text-xs text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Report {TARGET_LABELS[targetType]}
      </button>

      {open && (
        <form
          id={formId}
          action={formAction}
          className="mt-2 space-y-3 rounded-xl border border-border bg-side-card p-3"
        >
          {targetType === "post" && (
            <p className="text-xs text-text-secondary">
              Reporting a photo or video reports its whole post.
            </p>
          )}

          <div>
            <label htmlFor={reasonId} className="mb-1 block text-sm text-text-secondary">
              Reason
            </label>
            <select
              id={reasonId}
              name="reason"
              required
              defaultValue=""
              className={`${inputClass} min-h-11`}
            >
              <option value="" disabled>
                Choose a reason
              </option>
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {REASON_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={detailsId} className="mb-1 block text-sm text-text-secondary">
              Details (optional, 500 characters max)
            </label>
            <textarea
              id={detailsId}
              name="details"
              rows={3}
              maxLength={500}
              className={inputClass}
            />
          </div>

          {state && !state.ok && (
            <p role="alert" className="text-sm text-reaction-love">
              {state.error}
            </p>
          )}
          {state?.ok && (
            <p role="status" className="text-sm text-text-secondary">
              Thanks. Your report was sent to the platform admins.
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-light disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            {pending ? "Sending…" : "Send report"}
          </button>
        </form>
      )}
    </div>
  );
}
