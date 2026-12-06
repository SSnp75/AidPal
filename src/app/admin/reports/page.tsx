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

  // Reported text. Platform admins can read reported posts, comments, and events
  // through the open-report policies, so the queue shows what was reported.
  const postIds = rows.filter((r) => r.target_type === "post").map((r) => r.target_id);
  const commentIds = rows.filter((r) => r.target_type === "comment").map((r) => r.target_id);
  const eventIds = rows.filter((r) => r.target_type === "event").map((r) => r.target_id);
  const [postsRes, commentsRes, eventsRes] = await Promise.all([
    postIds.length
      ? supabase.from("posts").select("id,body").in("id", postIds).returns<{ id: string; body: string | null }[]>()
      : Promise.resolve({ data: [] as { id: string; body: string | null }[] }),
    commentIds.length
      ? supabase.from("comments").select("id,body").in("id", commentIds).returns<{ id: string; body: string }[]>()
      : Promise.resolve({ data: [] as { id: string; body: string }[] }),
    eventIds.length
      ? supabase
          .from("events")
          .select("id,title,description")
          .in("id", eventIds)
          .returns<{ id: string; title: string; description: string | null }[]>()
      : Promise.resolve({ data: [] as { id: string; title: string; description: string | null }[] }),
  ]);
  const reportedText = new Map<string, string>();
  for (const p of postsRes.data ?? []) reportedText.set(`post:${p.id}`, p.body ?? "");
  for (const c of commentsRes.data ?? []) reportedText.set(`comment:${c.id}`, c.body);
  for (const e of eventsRes.data ?? []) {
    reportedText.set(`event:${e.id}`, [e.title, e.description].filter(Boolean).join("\n\n"));
  }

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
                <p className="whitespace-pre-wrap">
                  <span className="font-medium text-text-primary">Reported text: </span>
                  <span className="text-text-secondary">
                    {reportedText.has(`${r.target_type}:${r.target_id}`)
                      ? reportedText.get(`${r.target_type}:${r.target_id}`) || "(no text)"
                      : "Not available. It may have been deleted."}
                  </span>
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
