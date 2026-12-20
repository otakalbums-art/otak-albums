import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { loadVariants, selectionLock, slotCount } from "@otak/supabase/album-variants";
import { isSeniorClass, parseQuestions } from "@otak/supabase/cabinet";

/**
 * GET /api/assistant — прогрес для помічника (app/assistant.tsx): лише лічильники,
 * без фото й посилань, щоб часті перевірки не навантажували трафік.
 */
export async function GET() {
  const token = cookies().get("otak_session")?.value;
  if (!token) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select(
      "id, album_variant_id, selection_confirmed_at, edit_until, classes(name, kind, status, album_type_id, questions, parent_editing_enabled, parent_gallery_enabled)"
    )
    .eq("session_token", token)
    .maybeSingle();
  const klass = (student as any)?.classes;
  if (!student || !klass || klass.status === "archived") return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });

  const albumTypeId = klass.album_type_id as string | null;
  const [slotsRes, variantsRes, filledRes, favRes, answersRes] = await Promise.all([
    albumTypeId
      ? supabase.from("album_type_slots").select("id, kind, label, max_photos, sort_order").eq("album_type_id", albumTypeId).eq("kind", "photo").order("sort_order")
      : Promise.resolve({ data: [] as any[] }),
    albumTypeId ? loadVariants(supabase, albumTypeId) : Promise.resolve({ rows: [] as any[] }),
    supabase.from("student_slot_photos").select("slot_id").eq("student_id", student.id),
    supabase.from("favorites").select("photo_id", { count: "exact", head: true }).eq("student_id", student.id),
    supabase.from("student_answers").select("question_key, answer").eq("student_id", student.id),
  ]);

  const have = new Map<string, number>();
  for (const r of (filledRes as any).data ?? []) have.set(r.slot_id, (have.get(r.slot_id) ?? 0) + 1);
  const slots = (((slotsRes as any).data ?? []) as any[])
    .map((s) => ({ id: s.id as string, label: s.label as string, need: slotCount(s, student.album_variant_id, (variantsRes as any).rows ?? []), have: have.get(s.id) ?? 0 }))
    .filter((s) => s.need > 0);

  const answered = new Map<string, string>(((answersRes as any).data ?? []).map((r: any) => [r.question_key, r.answer ?? ""]));
  const questions = parseQuestions(klass.questions);
  const lock = selectionLock(student.selection_confirmed_at, student.edit_until);

  return NextResponse.json(
    {
      studentId: student.id,
      senior: isSeniorClass(klass.kind, klass.name),
      galleryEnabled: klass.parent_gallery_enabled !== false,
      editingEnabled: klass.parent_editing_enabled !== false && !lock.locked,
      favorites: (favRes as any).count ?? 0,
      slots,
      questionsTotal: questions.length,
      questionsAnswered: questions.filter((q) => (answered.get(q.key) ?? "").trim()).length,
      confirmedAt: student.selection_confirmed_at,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
