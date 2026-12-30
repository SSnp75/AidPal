import type { ReportTargetType } from "@/lib/validation";
import AppealForm from "./AppealForm";

/** One row from the my_appealable_items RPC. */
export interface AppealableItem {
  target_type: ReportTargetType;
  target_id: string;
  label: string;
  appeal_status: "open" | "accepted" | "denied" | null;
}

const TYPE_LABEL: Record<ReportTargetType, string> = {
  post: "Post",
  comment: "Comment",
  event: "Event",
};

const APPEAL_STATUS_TEXT: Record<"open" | "accepted" | "denied", string> = {
  open: "Appeal open",
  accepted: "Appeal accepted",
  denied: "Appeal denied",
};

export default function AppealsSection({ items }: { items: AppealableItem[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-text-secondary">None of your content is removed.</p>;
  }

  return (
    <ul className="space-y-4">
      {items.map((item) => (
        <li
          key={`${item.target_type}:${item.target_id}`}
          className="space-y-3 rounded-xl border border-gray-700 p-4"
        >
          <p className="text-sm text-text-primary">
            <span className="font-medium">{TYPE_LABEL[item.target_type]} removed: </span>
            <span className="break-words text-text-secondary">{item.label || "(no text)"}</span>
          </p>
          {item.appeal_status === null ? (
            <AppealForm targetType={item.target_type} targetId={item.target_id} />
          ) : (
            <p className="text-sm text-text-secondary">{APPEAL_STATUS_TEXT[item.appeal_status]}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
