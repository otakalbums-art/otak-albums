import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { selectionLock } from "@otak/supabase/album-variants";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { isSeniorClass, parseQuestions } from "@otak/supabase/cabinet";

/**
 * GET /api/questionnaire — анкета класу й відповіді ЛИШЕ цієї дитини (для
 * сторінки «Сформувати альбом»). Зберігання — PUT /api/cabinet { answers }.
 */
export async function GET() {
  const token = cookies().get("otak_session")?.value;
  if (!token) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, selection_confirmed_at, edit_until, classes(name, kind, status, questions, parent_editing_enabled)")
    .eq("session_token", token)
    .maybeSingle();
  const klass = (student as any)?.classes;
  if (!student || !klass || klass.status === "archived") return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });

  const { data: rows, error } = await supabase
    .from("student_answers")
    .select("question_key, answer")
    .eq("student_id", student.id);
  // Без відповідей форму не показуємо: порожні поля могли б перезаписати збережене.
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    questions: parseQuestions(klass.questions),
    answers: Object.fromEntries((rows ?? []).map((r) => [r.question_key, r.answer])),
    senior: isSeniorClass(klass.kind, klass.name),
    editingEnabled: klass.parent_editing_enabled !== false && !selectionLock(student.selection_confirmed_at, student.edit_until).locked,
  });
}
