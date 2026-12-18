import { NextResponse } from "next/server";
import { missingSlots, SELECTION_LOCK_HOURS, selectionLock } from "@otak/supabase/album-variants";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { broadcastClassChange, classTitle } from "@otak/supabase/cabinet";
import { notifyAdmins } from "@otak/push";

/**
 * POST /api/album-slots/confirm — підтвердити відбір. Сервер сам
 * перевіряє, що кожен фото-слот типу альбому класу учня заповнений
 * — не довіряємо лише клієнтській перевірці. Через 24 год після
 * підтвердження редагування закривається (selectionLock).
 */
export async function POST() {
  const sessionToken = cookies().get("otak_session")?.value;
  if (!sessionToken) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });

  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, first_name, last_name, selection_confirmed_at, edit_until, album_variant_id, classes(id, name, schools(name), album_type_id, parent_editing_enabled, parent_gallery_enabled)")
    .eq("session_token", sessionToken)
    .single();
  if (!student) return NextResponse.json({ error: "Сесія недійсна" }, { status: 401 });
  // Повторне натискання не подовжує 24 години.
  if (student.selection_confirmed_at) return NextResponse.json({ ok: true, ...selectionLock(student.selection_confirmed_at, student.edit_until) });
  const lockedClass = (student as any).classes;
  if (lockedClass?.parent_gallery_enabled === false || lockedClass?.parent_editing_enabled === false) {
    return NextResponse.json({ error: "Вибір фото для альбому закритий" }, { status: 403 });
  }

  const albumTypeId = (student as any).classes?.album_type_id;
  if (!albumTypeId) return NextResponse.json({ error: "Для класу не обрано тип альбому" }, { status: 400 });

  // Потрібні місця й кількість фото — за варіантом альбому дитини (0022).
  const missing = await missingSlots(supabase, student.id, albumTypeId, student.album_variant_id);

  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Заповніть усі слоти перед підтвердженням: ${missing.join(", ")}` },
      { status: 400 }
    );
  }

  const confirmedAt = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from("students")
    .update({ selection_confirmed_at: confirmedAt })
    .eq("id", student.id)
    .is("selection_confirmed_at", null)
    .select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!updated?.length) return NextResponse.json({ ok: true });

  const klass = (student as any).classes;
  notifyAdmins(supabase, {
    tab: "crm",
    title: "Підтверджено відбір",
    body: `${student.last_name} ${student.first_name} (${classTitle(klass?.schools?.name, klass?.name) || "клас"}) підтвердила(в) відбір фото. Зміни можливі ще ${SELECTION_LOCK_HOURS} год, далі — в роботу`,
    url: `/classes/${klass?.id}/crm`,
  }).catch((err) => console.error("[push] confirm notify:", err));
  await broadcastClassChange(klass.id);

  return NextResponse.json({ ok: true, ...selectionLock(confirmedAt, student.edit_until) });
}
