export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

const RESEND_URL = "https://api.resend.com/emails";

// Returns null when email is off. Email turns on only when both RESEND_API_KEY and EMAIL_FROM are set.
export function createEmailSender(
  env: { RESEND_API_KEY?: string; EMAIL_FROM?: string },
  fetchImpl: typeof fetch = fetch
): EmailSender | null {
  const apiKey = env.RESEND_API_KEY ?? "";
  const from = env.EMAIL_FROM ?? "";
  if (!apiKey || !from) return null;

  return {
    async send(message) {
      const response = await fetchImpl(RESEND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
      });
      if (!response.ok) {
        throw new Error(`Resend responded with status ${response.status}`);
      }
    },
  };
}
