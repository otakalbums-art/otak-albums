import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { issueLinkSession, setSessionCookie } from "@/lib/link-session";
import { checkPhone, phoneCheckRequired } from "@/lib/phone-gate";

/** POST /api/auth/phone { token, phone } — «Безпека» (0033): вхід за персональним посиланням після номера телефону. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  if (!token) return NextResponse.json({ error: "Посилання недійсне" }, { status: 400 });

  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select(
      "id, first_name, last_name, session_token, first_login_at, phone, phone_fail_count, phone_fail_at, classes(id, name, schools(name), status, phone_check_enabled)"
    )
    .eq("access_token", token)
    .maybeSingle();
  const klass = (student as any)?.classes;
  if (!student || !klass || klass.status === "archived") {
    return NextResponse.json({ error: "Посилання недійсне" }, { status: 404 });
  }

  if (phoneCheckRequired(klass, student)) {
    const result = await checkPhone(supabase, student as any, body?.phone);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const { sessionToken, expiresAt } = await issueLinkSession(supabase, student as any, klass);
  return setSessionCookie(NextResponse.json({ ok: true }), sessionToken, expiresAt);
}
