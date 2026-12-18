import { NextResponse } from "next/server";
import { loadVariants, selectionLock, slotCount } from "@otak/supabase/album-variants";
import { isSeniorClass } from "@otak/supabase/cabinet";
import { slotCategories } from "@/lib/slot-categories";
import { loadNavLabel } from "@otak/supabase/nav-labels";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { signPhotoUrls } from "@otak/supabase/photo-variants";
import { loadPhotoCategories } from "@otak/supabase/photo-categories";

/**
 * GET /api/album-slots — фото-слоти (kind='photo') типу альбому класу
 * учня + поточні призначення учня в student_slot_photos + його favorites
 * (кандидат-пул для вибору) + чи підтвердив відбір.
 *
 * Авторизація: otak_session cookie -> students.session_token, той самий
 * підхід, що й apps/client/app/api/photos/route.ts.
 */
export async function GET() {
  const sessionToken = cookies().get("otak_session")?.value;
  if (!sessionToken) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });

  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, class_id, selection_confirmed_at, edit_until, album_variant_id, classes(name, kind, price_surcharge, album_type_id, parent_editing_enabled, parent_gallery_enabled, parent_download_enabled, parent_child_photos_enabled, album_types(price, base_description))")
    .eq("session_token", sessionToken)
    .single();

  if (!student) return NextResponse.json({ error: "Сесія недійсна" }, { status: 401 });

  const klass = (student as any).classes;
  const albumTypeId = klass?.album_type_id;
  // Перемикачі адміна: перегляд фото (приховує і вибрані фото) і редагування (замикає вибір).
  const galleryEnabled = klass?.parent_gallery_enabled !== false;
  // Через 24 год після підтвердження вибір передано в роботу — редагування закрите.
  const lock = selectionLock(student.selection_confirmed_at, student.edit_until);
  const editingEnabled = klass?.parent_editing_enabled !== false && !lock.locked;
  if (!albumTypeId) {
    return NextResponse.json({ slots: [], assignments: {}, favorites: [], confirmedAt: null, galleryEnabled, editingEnabled });
  }

  const { data: rawSlots } = await supabase
    .from("album_type_slots")
    .select("id, kind, label, max_photos, sort_order, position_labels, photo_categories")
    .eq("album_type_id", albumTypeId)
    .eq("kind", "photo")
    .order("sort_order");
  // Варіант альбому дитини (0022): скільки фото в кожному місці; місця з 0 — не показуємо.
  const { variants, rows: variantRows } = await loadVariants(supabase, albumTypeId);
  const variantId = (student as any).album_variant_id as string | null;
  const slots = (rawSlots ?? [])
    .map((s: any) => ({ ...s, max_photos: slotCount(s, variantId, variantRows) }))
    .filter((s: any) => s.max_photos > 0);
  const variantInfo = {
    variants: variants
      .filter((v) => v.enabled !== false || v.id === variantId)
      .map((v) => ({ id: v.id, name: v.name, description: v.description, price: v.price })),
    variantId,
    // Ціна базового альбому для цього класу: ціна типу + надбавка класу (0029).
    basePrice: klass?.album_types?.price != null ? klass.album_types.price + (klass.price_surcharge ?? 0) : null,
    baseDescription: klass?.album_types?.base_description ?? null,
  };

  const slotIds = (slots ?? []).map((s: any) => s.id);

  if (!galleryEnabled) {
    return NextResponse.json({
      slots: slots ?? [],
      assignments: {},
      favorites: [],
      confirmedAt: student.selection_confirmed_at,
      ...lock,
      galleryEnabled,
      editingEnabled,
      ...variantInfo,
    });
  }

  const [{ data: assignedRows }, { data: favoriteRows }] = await Promise.all([
    slotIds.length
      ? supabase
          .from("student_slot_photos")
          .select("slot_id, photos(id, filename, storage_path, category)")
          .eq("student_id", student.id)
          .in("slot_id", slotIds)
          // Порядок = позиція в альбомі («Сторінка 1», «Сторінка 2»…).
          .order("sort_order")
      : Promise.resolve({ data: [] as any[] }),
    supabase
      .from("favorites")
      .select("photos(id, filename, storage_path, category)")
      .eq("student_id", student.id),
  ]);

  // Фото з прихованих від батьків категорій не показуємо (у базі вибір лишається).
  const categories = await loadPhotoCategories(supabase);
  const hidden = new Set(categories.filter((c) => c.hidden_from_parents).map((c) => c.key));
  // Для кожного місця — лише потрібні категорії (портрети, куб…), 0027.
  const allowed = await slotCategories(supabase, student.class_id, slots, [...hidden]);
  for (const rows of [assignedRows, favoriteRows]) {
    for (const r of (rows ?? []) as any[]) if (r.photos && hidden.has(r.photos.category)) r.photos = null;
  }

  // Signed URLs одним батчем для всіх задіяних фото (призначені + обрані).
  const paths = new Set<string>();
  for (const r of assignedRows ?? []) if ((r as any).photos?.storage_path) paths.add((r as any).photos.storage_path);
  for (const r of favoriteRows ?? []) if ((r as any).photos?.storage_path) paths.add((r as any).photos.storage_path);
  // Мініатюри (~480 px) замість оригіналів — packages/supabase/src/photo-variants.ts.
  // Завантаження вимкнено — і тут лише крихітні копії (~160 px), як у галереї.
  const urlByPath = await signPhotoUrls(
    supabase,
    [...paths],
    (student as any).classes?.parent_download_enabled === false ? "tiny" : "thumb"
  );

  const assignments: Record<string, { id: string; filename: string; url: string | null }[]> = {};
  (assignedRows ?? []).forEach((r: any) => {
    if (!r.photos) return;
    const list = assignments[r.slot_id] ?? [];
    const url: string | null = urlByPath.get(r.photos.storage_path) ?? null;
    list.push({ id: r.photos.id, filename: r.photos.filename, url });
    assignments[r.slot_id] = list;
  });

  const favorites = (favoriteRows ?? [])
    .filter((r: any) => r.photos)
    .map((r: any) => ({ id: r.photos.id, filename: r.photos.filename, category: r.photos.category, url: urlByPath.get(r.photos.storage_path) ?? null }));

  return NextResponse.json({
    slots: slots.map((s: any) => ({
      ...s,
      photo_categories: allowed.get(s.id) ?? [],
      category_labels: categories.filter((c) => allowed.get(s.id)?.includes(c.key)).map((c) => c.label),
    })),
    assignments,
    favorites,
    confirmedAt: student.selection_confirmed_at,
    ...lock,
    galleryEnabled,
    editingEnabled,
    // Завантаження вимкнено адміном — без перегляду на весь екран, як у галереї.
    downloadEnabled: klass?.parent_download_enabled !== false,
    senior: isSeniorClass(klass?.kind, klass?.name),
    findLabel: await loadNavLabel(supabase, "findChild", isSeniorClass(klass?.kind, klass?.name)),
    childPhotosEnabled: klass?.parent_child_photos_enabled !== false,
    ...variantInfo,
  });
}
