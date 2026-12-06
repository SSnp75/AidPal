import { notFound } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import ReviewButtons from "@/app/admin/ReviewButtons";
import type { ReportReason, ReportTargetType } from "@/lib/validation";

interface OpenReport {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  details: string | null;
  created_at: string;
}

export default async function AdminReportsPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <SupabaseNotConfigured />
      </div>
    );
  }

  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  // Non-admins get the 404 page, not a redirect, so the route is not revealed.
  if (!isAdmin) notFound();

  const { data: reports } = await supabase
    .from("reports")
    .select("id,target_type,target_id,reason,details,created_at")
    .eq("status", "open")
    .order("created_at", { ascending: true })
    .returns<OpenReport[]>();
  const rows = reports ?? [];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold text-text-primary">Reports</h1>
      <p className="mt-1 text-text-secondary">
        Open reports. Remove hides an item from everyone except its author and platform admins.
        Restore makes it visible again.
      </p>

      {rows.length === 0 ? (
        <p className="mt-6 text-text-secondary">No open reports.</p>
      ) : (
        <ul className="mt-6 space-y-4">
          {rows.map((r) => (
            <li
              key={r.id}
              className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5"
            >
              <div className="space-y-1 text-sm">
                <p>
                  <span className="font-medium text-text-primary">Type: </span>
                  <span className="text-text-secondary">{r.target_type}</span>
                </p>
                <p className="break-all">
                  <span className="font-medium text-text-primary">Target ID: </span>
                  <span className="text-text-secondary">{r.target_id}</span>
                </p>
                <p>
                  <span className="font-medium text-text-primary">Reason: </span>
                  <span className="text-text-secondary">{r.reason}</span>
                </p>
                <p className="whitespace-pre-wrap">
                  <span className="font-medium text-text-primary">Details: </span>
                  <span className="text-text-secondary">{r.details ?? "None"}</span>
                </p>
                <p>
                  <span className="font-medium text-text-primary">Reported: </span>
                  <span className="text-text-secondary">
                    {new Date(r.created_at).toLocaleString()}
                  </span>
                </p>
              </div>
              <ReviewButtons targetType={r.target_type} targetId={r.target_id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
