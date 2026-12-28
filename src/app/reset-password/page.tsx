import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import ResetPasswordForm from "./ResetPasswordForm";

export default async function ResetPasswordPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <SupabaseNotConfigured />
      </div>
    );
  }

  // The callback stores a recovery session in cookies. Without one, the link is spent or invalid.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <div className="mx-auto max-w-md">
          <h1 className="text-2xl font-bold text-teal-400 mb-6">Reset password</h1>
          <p role="alert" className="text-red-400 text-sm">
            This reset link has expired or was already used.
          </p>
          <p className="mt-4 text-sm text-gray-400">
            <Link href="/forgot-password" className="text-teal-400 hover:underline">
              Request a new reset link
            </Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <ResetPasswordForm />
    </div>
  );
}
