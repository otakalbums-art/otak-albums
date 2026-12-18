import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { classTitle } from "@otak/supabase/cabinet";

/** GET /api/me — ПІБ дитини/учня й клас для шапки сайту (site-nav.tsx). */
export async function GET() {
  const token = cookies().get("otak_session")?.value;
  if (!token) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("first_name, last_name, classes(name, status, schools(name))")
    .eq("session_token", token)
    .maybeSingle();
  const klass = (student as any)?.classes;
  if (!student || !klass || klass.status === "archived") return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
  return NextResponse.json(
    {
      name: `${student.last_name ?? ""} ${student.first_name ?? ""}`.trim(),
      classTitle: classTitle(klass.schools?.name, klass.name),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
