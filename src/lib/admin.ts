import { createAuthClient } from "@/lib/supabase/server";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export async function requireAdmin() {
  const auth = await createAuthClient();
  const {
    data: { user },
    error,
  } = await auth.auth.getUser();

  if (error || !user || user.app_metadata?.role !== "admin") {
    return {
      response: NextResponse.json(
        { error: "Không có quyền truy cập." },
        { status: 401 }
      ),
      admin: null as null,
    };
  }

  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );

  return { response: null, admin: { user, db } };
}
