const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileEnv = {
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
};

/**
 * Turnstile is on only when both keys are set. Setting one key leaves it off
 * and logs a warning so the misconfiguration is visible.
 */
export function isTurnstileEnabled(env: TurnstileEnv): boolean {
  const hasSite = Boolean(env.TURNSTILE_SITE_KEY);
  const hasSecret = Boolean(env.TURNSTILE_SECRET_KEY);
  if (hasSite !== hasSecret) {
    console.warn(
      "[turnstile] Only one of TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY is set. Turnstile is off."
    );
  }
  return hasSite && hasSecret;
}

export async function verifyTurnstile(args: {
  token: string;
  secret: string;
  remoteIp?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  if (!args.token) return false;

  const fetchImpl = args.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    secret: args.secret,
    response: args.token,
  });
  if (args.remoteIp) body.set("remoteip", args.remoteIp);

  try {
    const res = await fetchImpl(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const json = (await res.json()) as { success?: unknown };
    return json.success === true;
  } catch (e) {
    console.error("[turnstile] siteverify failed", e);
    return false;
  }
}
