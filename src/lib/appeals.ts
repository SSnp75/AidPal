/** Pure helpers for content appeals. No network, no side effects. */

export const APPEAL_REASON_MAX = 1000;

export type AppealReasonResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

/** The appeal reason, trimmed. Counted in code points, like the table CHECK on the trimmed text. */
export function validateAppealReason(raw: unknown): AppealReasonResult {
  const error = "Appeal is required (1–1000 characters).";
  if (typeof raw !== "string") {
    return { ok: false, error };
  }
  const value = raw.trim();
  const length = [...value].length;
  if (length < 1 || length > APPEAL_REASON_MAX) {
    return { ok: false, error };
  }
  return { ok: true, value };
}

export const APPEAL_DECISIONS = ["accept", "deny"] as const;
export type AppealDecision = (typeof APPEAL_DECISIONS)[number];

export function isAppealDecision(raw: unknown): raw is AppealDecision {
  return typeof raw === "string" && (APPEAL_DECISIONS as readonly string[]).includes(raw);
}

export type AppealAction = "restore" | "suspend";

/** The admin_review_target action that carries out an appeal decision. */
export function appealActionFor(decision: AppealDecision): AppealAction {
  return decision === "accept" ? "restore" : "suspend";
}
