import { isSupabaseConfigured } from "@/lib/supabase/config";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import RegisterForm from "./RegisterForm";
import { isTurnstileEnabled } from "@/lib/turnstile";

export default function RegisterPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <SupabaseNotConfigured />
      </div>
    );
  }
  const turnstileSiteKey = isTurnstileEnabled({
    TURNSTILE_SITE_KEY: process.env.TURNSTILE_SITE_KEY,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
  })
    ? process.env.TURNSTILE_SITE_KEY ?? null
    : null;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <RegisterForm turnstileSiteKey={turnstileSiteKey} />
    </div>
  );
}
