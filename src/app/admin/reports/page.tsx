import { notFound } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import ReviewButtons from "@/app/admin/ReviewButtons";
import AppealButtons from "@/app/admin/AppealButtons";
import type { ReportReason, ReportTargetType } from "@/lib/validation";

interface OpenReport {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  details: string | null;
  created_at: string;
}

interface OpenAppeal {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: string;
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

  // Open appeals the caller can read. RLS limits them to platform admins, moderators of the item's
  // group, and each appellant's own appeal.
  const { data: appealRows } = await supabase
    .from("content_appeals")
    .select("id,target_type,target_id,reason,created_at")
    .eq("status", "open")
    .order("created_at", { ascending: true })
    .returns<OpenAppeal[]>();
  const appeals = appealRows ?? [];

  // Non-admins get the 404 page, not a redirect, so the route is not revealed. A non-admin who can
  // read an open appeal gets the page with the Appeals section only.
  if (!isAdmin && appeals.length === 0) notFound();

  if (!isAdmin) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <h1 className="text-2xl font-semibold text-text-primary">Appeals</h1>
        <p className="mt-1 text-text-secondary">Open appeals for items you can moderate. Read only.</p>
        <OpenAppeals appeals={appeals} canDecide={false} />
      </div>
    );
  }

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

      <section aria-labelledby="admin-appeals" className="mt-10">
        <h2 id="admin-appeals" className="text-xl font-semibold text-text-primary">
          Appeals
        </h2>
        <p className="mt-1 text-text-secondary">
          Open appeals. Accept restores the item. Deny keeps it removed.
        </p>
        <OpenAppeals appeals={appeals} canDecide />
      </section>
    </div>
  );
}

function OpenAppeals({ appeals, canDecide }: { appeals: OpenAppeal[]; canDecide: boolean }) {
  if (appeals.length === 0) {
    return <p className="mt-6 text-text-secondary">No open appeals.</p>;
  }

  return (
    <ul className="mt-6 space-y-4">
      {appeals.map((a) => (
        <li key={a.id} className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="space-y-1 text-sm">
            <p>
              <span className="font-medium text-text-primary">Type: </span>
              <span className="text-text-secondary">{a.target_type}</span>
            </p>
            <p className="break-all">
              <span className="font-medium text-text-primary">Target ID: </span>
              <span className="text-text-secondary">{a.target_id}</span>
            </p>
            <p className="whitespace-pre-wrap">
              <span className="font-medium text-text-primary">Appeal: </span>
              <span className="text-text-secondary">{a.reason}</span>
            </p>
            <p>
              <span className="font-medium text-text-primary">Appealed: </span>
              <span className="text-text-secondary">{new Date(a.created_at).toLocaleString()}</span>
            </p>
          </div>
          {canDecide && <AppealButtons appealId={a.id} />}
        </li>
      ))}
    </ul>
  );
}
