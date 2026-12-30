import { NextResponse, type NextRequest } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createEmailSender } from "@/lib/notifications/email";
import { renderNotification, type NotificationRow } from "@/lib/notifications/templates";
import { buildPushPayload, isGoneStatus, isPushEnabled } from "@/lib/push";

const BATCH_SIZE = 50;

type ClaimedRow = NotificationRow & { id: string; channel: string; recipient_id: string | null };

// Queues due reminders and sends queued email and push. Called hourly by .github/workflows/event-reminders.yml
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
  const pushReady = configurePush();
  const channels = [...(sender ? ["email"] : []), ...(pushReady ? ["push"] : [])];
  if (channels.length === 0) {
    return NextResponse.json({ refreshed: true, emailEnabled: false, sent: 0 });
  }

  const { data, error: claimError } = await supabase.rpc("claim_notifications", {
    _secret: cronSecret,
    _channels: channels,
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
      if (row.channel === "push") {
        error = await sendPushRow(supabase, cronSecret, row, siteUrl);
      } else {
        if (!sender) throw new Error("Email is not configured.");
        if (!row.recipient_email) throw new Error("Recipient has no email address.");
        const { subject, text } = renderNotification(row, siteUrl);
        await sender.send({ to: row.recipient_email, subject, text });
      }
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

  return NextResponse.json({ refreshed: true, emailEnabled: sender !== null, sent, failed });
}

// Sets the VAPID keys for this request. Returns false when push is off or the keys are rejected,
// so push rows stay queued instead of failing.
function configurePush(): boolean {
  const keys = { VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY };
  if (!isPushEnabled(keys)) return false;
  try {
    setVapidDetails(
      process.env.VAPID_SUBJECT ?? "",
      process.env.VAPID_PUBLIC_KEY ?? "",
      process.env.VAPID_PRIVATE_KEY ?? ""
    );
    return true;
  } catch (e) {
    console.error("[notifications/dispatch] vapid", e instanceof Error ? e.message : e);
    return false;
  }
}

// Sends one push row to every subscription of its recipient. The push service reports a gone
// subscription with 404 or 410, and that subscription is deleted. Returns an error message when a send
// failed for another reason, otherwise null.
async function sendPushRow(
  supabase: SupabaseClient,
  cronSecret: string,
  row: ClaimedRow,
  siteUrl: string
): Promise<string | null> {
  if (!row.recipient_id) return "Push row has no recipient.";
  const { data, error } = await supabase.rpc("push_subscriptions_for_recipient", {
    _secret: cronSecret,
    _recipient: row.recipient_id,
  });
  if (error) return error.message;

  const payload = buildPushPayload(row, siteUrl);
  let failure: string | null = null;
  for (const sub of (data ?? []) as { endpoint: string; p256dh: string; auth_key: string }[]) {
    try {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
        payload
      );
    } catch (e) {
      const statusCode = (e as { statusCode?: number }).statusCode;
      if (isGoneStatus(statusCode)) {
        const { error: goneError } = await supabase.rpc("mark_push_gone", {
          _secret: cronSecret,
          _endpoint: sub.endpoint,
        });
        if (goneError) console.error("[notifications/dispatch] mark gone", goneError.message);
      } else {
        failure = e instanceof Error ? e.message : "Push send failed.";
        console.error("[notifications/dispatch] push", row.id, failure);
      }
    }
  }
  return failure;
}
