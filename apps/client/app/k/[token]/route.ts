import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { issueLinkSession, setSessionCookie } from "@/lib/link-session";
import { phoneCheckRequired } from "@/lib/phone-gate";

/**
 * GET /k/[token] — персональне посилання дитини (students.access_token).
 * Діє, доки дитину не видалили з класу (або клас не в архіві). Ставить ту
 * саму сесійну cookie, що й вхід за прізвищем, тож після нього працюють і
 * кабінет, і галерея, і формування альбому. Повторний перехід за
 * посиланням (інший телефон, PWA) просто відновлює сесію.
 *
 * «Безпека» (0033): якщо в класі увімкнено перевірку і в дитини є номер, новий
 * пристрій спершу йде на /k/[token]/verify; уже залогінений пристрій — одразу в галерею.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: { token: string } }) {
  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, first_name, last_name, session_token, first_login_at, phone, classes(id, name, schools(name), status, phone_check_enabled)")
    .eq("access_token", params.token)
    .maybeSingle();

  const klass = (student as any)?.classes;
  if (!student || !klass || klass.status === "archived") {
    return NextResponse.redirect(new URL("/link-invalid", req.url));
  }

  if (phoneCheckRequired(klass, student)) {
    const current = cookies().get("otak_session")?.value;
    if (!current || current !== student.session_token) {
      return NextResponse.redirect(new URL(`/k/${encodeURIComponent(params.token)}/verify`, req.url));
    }
  }

  const { sessionToken, expiresAt } = await issueLinkSession(supabase, student as any, klass);
  // Одразу в галерею — головне, заради чого батьки відкривають посилання (кабінет — у меню).
  return setSessionCookie(NextResponse.redirect(new URL("/gallery", req.url)), sessionToken, expiresAt);
}
