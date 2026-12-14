import { NextResponse } from "next/server";
import { loadVariants, slotCount } from "@otak/supabase/album-variants";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { classTitle } from "@otak/supabase/cabinet";
import { notifyAdmins } from "@otak/push";

/**
 * POST /api/album-slots/confirm — підтвердити відбір. Сервер сам
 * перевіряє, що кожен фото-слот типу альбому класу учня заповнений
 * (є хоч 1 фото) — не довіряємо лише клієнтській перевірці.
 */
export async function POST() {
  const sessionToken = cookies().get("otak_session")?.value;
  if (!sessionToken) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });

  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, first_name, last_name, classes(id, name, schools(name), album_type_id, parent_editing_enabled, parent_gallery_enabled)")
    .eq("session_token", sessionToken)
    .single();
  if (!student) return NextResponse.json({ error: "Сесія недійсна" }, { status: 401 });
  const lockedClass = (student as any).classes;
  if (lockedClass?.parent_gallery_enabled === false || lockedClass?.parent_editing_enabled === false) {
    return NextResponse.json({ error: "Вибір фото для альбому закритий" }, { status: 403 });
  }

  const albumTypeId = (student as any).classes?.album_type_id;
  if (!albumTypeId) return NextResponse.json({ error: "Для класу не обрано тип альбому" }, { status: 400 });

  const { data: allSlots } = await supabase
    .from("album_type_slots")
    .select("id, kind, label, max_photos")
    .eq("album_type_id", albumTypeId)
    .eq("kind", "photo");
  // Потрібні місця й кількість фото — за варіантом альбому дитини (0022).
  const { data: me } = await supabase.from("students").select("album_variant_id").eq("id", student.id).single();
  const { rows: variantRows } = await loadVariants(supabase, albumTypeId);
  const need = new Map((allSlots ?? []).map((s: any) => [s.id, slotCount(s, me?.album_variant_id, variantRows)]));
  const slots = (allSlots ?? []).filter((s: any) => (need.get(s.id) ?? 0) > 0);

  const slotIds = (slots ?? []).map((s: any) => s.id);
  const { data: filled } = slotIds.length
    ? await supabase.from("student_slot_photos").select("slot_id").eq("student_id", student.id).in("slot_id", slotIds)
    : { data: [] as any[] };

  const filledCount = new Map<string, number>();
  for (const f of filled ?? []) filledCount.set(f.slot_id, (filledCount.get(f.slot_id) ?? 0) + 1);
  const missing = slots.filter((s: any) => (filledCount.get(s.id) ?? 0) < (need.get(s.id) ?? 1));

  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Заповніть усі слоти перед підтвердженням: ${missing.map((s: any) => s.label).join(", ")}` },
      { status: 400 }
    );
  }

  await supabase.from("students").update({ selection_confirmed_at: new Date().toISOString() }).eq("id", student.id);

  const klass = (student as any).classes;
  notifyAdmins(supabase, {
    tab: "crm",
    title: "Підтверджено відбір",
    body: `${student.last_name} ${student.first_name} (${classTitle(klass?.schools?.name, klass?.name) || "клас"}) підтвердила(в) відбір фото`,
    url: `/classes/${klass?.id}/crm`,
  }).catch((err) => console.error("[push] confirm notify:", err));

  return NextResponse.json({ ok: true });
}
