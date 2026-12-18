import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { SELECTION_LOCKED_MESSAGE, selectionLock } from "@otak/supabase/album-variants";
import { notifyAdmins } from "@otak/push";
import { broadcastClassChange, classTitle } from "@otak/supabase/cabinet";

const MAX = 100;

/**
 * PUT /api/photos/[id]/comment { comment } — коментар батьків до фото
 * (побажання до ретуші, до 100 символів; 0021_photo_comments.sql).
 * Порожній — видалити. Адмін бачить у CRM (колонка «Побажання до фото»).
 * Як і решта змін батьків — лише поки адмін не закрив редагування для класу.
 */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const token = cookies().get("otak_session")?.value;
  if (!token) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });

  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, first_name, last_name, class_id, selection_confirmed_at, edit_until, classes(id, name, schools(name), status, parent_editing_enabled, parent_gallery_enabled)")
    .eq("session_token", token)
    .maybeSingle();
  const klass = (student as any)?.classes;
  if (!student || !klass || klass.status === "archived") return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
  if (selectionLock(student.selection_confirmed_at, student.edit_until).locked) {
    return NextResponse.json({ error: SELECTION_LOCKED_MESSAGE }, { status: 403 });
  }
  if (klass.parent_editing_enabled === false || klass.parent_gallery_enabled === false) {
    return NextResponse.json({ error: "Коментарі для класу закриті" }, { status: 403 });
  }

  const { data: photo } = await supabase
    .from("photos")
    .select("id, class_id, filename, file_type")
    .eq("id", params.id)
    .maybeSingle();
  if (!photo || photo.class_id !== student.class_id || photo.file_type !== "jpeg") {
    return NextResponse.json({ error: "Фото не знайдено" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const comment = String(body?.comment ?? "").replace(/\s+/g, " ").trim().slice(0, MAX);

  if (!comment) {
    await supabase.from("photo_comments").delete().eq("student_id", student.id).eq("photo_id", photo.id);
    await broadcastClassChange(klass.id);
    return NextResponse.json({ ok: true, comment: null });
  }

  const { data: before } = await supabase
    .from("photo_comments")
    .select("comment")
    .eq("student_id", student.id)
    .eq("photo_id", photo.id)
    .maybeSingle();
  const { error } = await supabase
    .from("photo_comments")
    .upsert(
      { student_id: student.id, photo_id: photo.id, comment, updated_at: new Date().toISOString() },
      { onConflict: "student_id,photo_id" }
    );
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await broadcastClassChange(klass.id);
  if (before?.comment !== comment) {
    await notifyAdmins(supabase, {
      tab: "crm",
      title: before ? "Батьки змінили побажання до фото" : "Побажання до фото",
      body: `${student.last_name} ${student.first_name} (${classTitle(klass.schools?.name, klass.name)}), ${photo.filename}: «${comment}»`,
      url: `/classes/${klass.id}/crm`,
    }).catch((err) => console.error("[push] photo comment:", err));
  }
  return NextResponse.json({ ok: true, comment });
}
