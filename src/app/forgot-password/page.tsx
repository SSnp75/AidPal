import { isSupabaseConfigured } from "@/lib/supabase/config";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import ForgotPasswordForm from "./ForgotPasswordForm";

export default function ForgotPasswordPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <SupabaseNotConfigured />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <ForgotPasswordForm />
    </div>
  );
}
