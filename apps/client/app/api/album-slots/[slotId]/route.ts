import { NextResponse } from "next/server";
import { loadVariants, missingSlots, SELECTION_LOCKED_MESSAGE, selectionLock, slotCount } from "@otak/supabase/album-variants";
import { slotCategories } from "@/lib/slot-categories";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { hiddenCategoryKeys, inList } from "@otak/supabase/photo-categories";

/**
 * PUT /api/album-slots/[slotId] — учень призначає слоту фото свого класу
 * (з обраного або загальної галереї). Body: { photoIds: string[] }
 *
 * Перевірки: слот — kind='photo' типу альбому класу учня; кожен photoId —
 * JPEG цього ж класу (не можна підсунути чуже фото);
 * не більше slot.max_photos. Після підтвердження змінювати можна ще 24 год
 * (selectionLock); зміна не подовжує цей час. Підтвердження знімається, лише
 * якщо якесь місце лишилось незаповненим — у роботу таке віддавати не можна.
 */
export async function PUT(req: Request, { params }: { params: { slotId: string } }) {
  const sessionToken = cookies().get("otak_session")?.value;
  if (!sessionToken) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });

  const { photoIds } = await req.json();
  if (!Array.isArray(photoIds)) return NextResponse.json({ error: "photoIds має бути масивом" }, { status: 400 });

  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, class_id, album_variant_id, selection_confirmed_at, edit_until, classes(album_type_id, parent_editing_enabled, parent_gallery_enabled)")
    .eq("session_token", sessionToken)
    .single();
  if (!student) return NextResponse.json({ error: "Сесія недійсна" }, { status: 401 });
  if (selectionLock(student.selection_confirmed_at, student.edit_until).locked) {
    return NextResponse.json({ error: SELECTION_LOCKED_MESSAGE }, { status: 403 });
  }
  const lockedClass = (student as any).classes;
  if (lockedClass?.parent_gallery_enabled === false || lockedClass?.parent_editing_enabled === false) {
    return NextResponse.json({ error: "Вибір фото для альбому закритий" }, { status: 403 });
  }

  const { data: slot } = await supabase
    .from("album_type_slots")
    .select("id, kind, max_photos, album_type_id, photo_categories")
    .eq("id", params.slotId)
    .maybeSingle();
  if (!slot || slot.kind !== "photo" || slot.album_type_id !== (student as any).classes?.album_type_id) {
    return NextResponse.json({ error: "Слот не знайдено" }, { status: 404 });
  }
  const { rows: variantRows } = await loadVariants(supabase, slot.album_type_id);
  const allowed = slotCount(slot, (student as any).album_variant_id, variantRows);
  if (photoIds.length > allowed) {
    return NextResponse.json({ error: `Для цього місця можна обрати не більше ${allowed} фото` }, { status: 400 });
  }

  // Обирати можна будь-яке JPEG-фото свого класу — з обраного чи із загальної галереї.
  if (photoIds.length > 0) {
    const hidden = await hiddenCategoryKeys(supabase);
    let ownQuery = supabase
      .from("photos")
      .select("id, category")
      .eq("class_id", (student as any).class_id)
      .eq("file_type", "jpeg")
      .in("id", photoIds);
    if (hidden.length) ownQuery = ownQuery.not("category", "in", inList(hidden));
    const { data: own } = await ownQuery;
    if ((own ?? []).length !== new Set(photoIds).size) {
      return NextResponse.json({ error: "Можна обирати лише фото свого класу" }, { status: 400 });
    }
    // Лише з категорій цього місця (0027); те, що вже було обрано раніше, лишити можна.
    const categories = (await slotCategories(supabase, (student as any).class_id, [slot], hidden)).get(slot.id) ?? [];
    const outside = categories.length ? (own ?? []).filter((p) => !categories.includes(p.category)) : [];
    if (outside.length) {
      const { data: current } = await supabase
        .from("student_slot_photos")
        .select("photo_id")
        .eq("student_id", student.id)
        .eq("slot_id", params.slotId);
      const kept = new Set((current ?? []).map((r) => r.photo_id));
      if (outside.some((p) => !kept.has(p.id))) {
        return NextResponse.json({ error: "Це фото не підходить для цього місця — оберіть з тих, що показані" }, { status: 400 });
      }
    }
  }

  await supabase.from("student_slot_photos").delete().eq("student_id", student.id).eq("slot_id", params.slotId);
  if (photoIds.length > 0) {
    const { error } = await supabase.from("student_slot_photos").insert(
      photoIds.map((photoId: string, i: number) => ({
        student_id: student.id,
        slot_id: params.slotId,
        photo_id: photoId,
        sort_order: i,
      }))
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  let confirmationReset = false;
  if (student.selection_confirmed_at) {
    const missing = await missingSlots(supabase, student.id, slot.album_type_id, student.album_variant_id);
    if (missing.length) {
      await supabase.from("students").update({ selection_confirmed_at: null }).eq("id", student.id);
      confirmationReset = true;
    }
  }

  return NextResponse.json({ ok: true, confirmationReset });
}
