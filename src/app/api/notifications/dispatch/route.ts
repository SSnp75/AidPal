import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createEmailSender } from "@/lib/notifications/email";
import { renderNotification, type NotificationRow } from "@/lib/notifications/templates";

const BATCH_SIZE = 50;

type ClaimedRow = NotificationRow & { id: string };

// Queues due reminders and sends queued email. Called hourly by .github/workflows/event-reminders.yml
// with CRON_SECRET as a bearer token. The database checks that secret against a stored hash, so this
// route uses only the anon key and never holds a service-role key.
export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (!isAuthorizedCron(request.headers.get("authorization"), cronSecret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const config = getSupabaseConfig();
  if (!config) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }
  const supabase = createClient(config.url, config.anonKey);

  const { error: refreshError } = await supabase.rpc("refresh_notification_queue", {
    _secret: cronSecret,
  });
  if (refreshError) {
    console.error("[notifications/dispatch] refresh", refreshError.message);
    return NextResponse.json({ error: "Refresh failed." }, { status: 500 });
  }

  const sender = createEmailSender({
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
  });
  if (!sender) {
    return NextResponse.json({ refreshed: true, emailEnabled: false, sent: 0 });
  }

  const { data, error: claimError } = await supabase.rpc("claim_notifications", {
    _secret: cronSecret,
    _channels: ["email"],
    _limit: BATCH_SIZE,
  });
  if (claimError) {
    console.error("[notifications/dispatch] claim", claimError.message);
    return NextResponse.json({ error: "Claim failed." }, { status: 500 });
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  let sent = 0;
  let failed = 0;
  for (const row of (data ?? []) as ClaimedRow[]) {
    let error: string | null = null;
    try {
      if (!row.recipient_email) throw new Error("Recipient has no email address.");
      const { subject, text } = renderNotification(row, siteUrl);
      await sender.send({ to: row.recipient_email, subject, text });
    } catch (e) {
      error = e instanceof Error ? e.message : "Send failed.";
      console.error("[notifications/dispatch] send", row.id, error);
    }

    const { error: markError } = await supabase.rpc("mark_notification", {
      _secret: cronSecret,
      _id: row.id,
      _ok: error === null,
      _error: error,
    });
    if (markError) console.error("[notifications/dispatch] mark", markError.message);

    if (error === null) sent++;
    else failed++;
  }

  return NextResponse.json({ refreshed: true, emailEnabled: true, sent, failed });
}
