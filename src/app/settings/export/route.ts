import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { buildExportFileName, exportStatus } from "@/lib/account";

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured. See README.md." },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (exportStatus(user?.id ?? null) === 401) {
    return NextResponse.json(
      { error: "Sign in to download your data." },
      { status: 401 }
    );
  }

  const { data, error } = await supabase.rpc("export_my_data");
  if (error) {
    console.error("[settings/export]", request.nextUrl.pathname, error.message);
    return NextResponse.json(
      {
        error:
          error.code === "42501"
            ? "Sign in to download your data."
            : "Could not build your data export. Try again.",
      },
      { status: error.code === "42501" ? 401 : 500 }
    );
  }

  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${buildExportFileName(new Date())}"`,
      "Cache-Control": "no-store",
    },
  });
}
