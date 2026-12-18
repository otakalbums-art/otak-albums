/**
 * Варіанти альбому (supabase/migrations/0022_album_variants.sql): скільки фото
 * потрібно в кожному фото-місці для дитини з обраним варіантом, доплата,
 * номер кадру для CRM.
 */
export type AlbumVariant = {
  id: string;
  album_type_id: string;
  name: string;
  description: string | null;
  price: number;
  promote: boolean;
  /** false — вимкнено: батьки не бачать, у тих, хто вже обрав, лишається. */
  enabled: boolean;
  image_path: string | null;
  sort_order: number;
};
export type VariantSlotRow = { variant_id: string; slot_id: string; photo_count: number };
export type SlotLike = { id: string; kind: string; max_photos: number };

/** Кількість фото в місці для варіанту (без варіанту чи без рядка — базова). 0 — місця немає. */
export function slotCount(slot: SlotLike, variantId: string | null | undefined, rows: VariantSlotRow[]) {
  if (slot.kind !== "photo") return 0;
  const row = variantId ? rows.find((r) => r.variant_id === variantId && r.slot_id === slot.id) : undefined;
  return row ? row.photo_count : slot.max_photos;
}

/** Доплата за варіант (0 — без варіанту). */
export function variantPrice(variants: AlbumVariant[], variantId: string | null | undefined) {
  return variants.find((v) => v.id === variantId)?.price ?? 0;
}

/** «R1__6486.JPG» -> «6486»: у таблицях записують лише номер кадру. */
export function frameNumber(filename: string) {
  const all = filename.match(/\d+/g);
  return all ? all[all.length - 1] : filename.replace(/\.[^.]+$/, "");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadVariants(supabase: any, albumTypeId: string | null | undefined) {
  if (!albumTypeId) return { variants: [] as AlbumVariant[], rows: [] as VariantSlotRow[] };
  const { data: variants } = await supabase
    .from("album_variants")
    .select("id, album_type_id, name, description, price, promote, enabled, image_path, sort_order")
    .eq("album_type_id", albumTypeId)
    .order("sort_order")
    .order("created_at");
  const ids = (variants ?? []).map((v: AlbumVariant) => v.id);
  const { data: rows } = ids.length
    ? await supabase.from("album_variant_slots").select("variant_id, slot_id, photo_count").in("variant_id", ids)
    : { data: [] };
  return { variants: (variants ?? []) as AlbumVariant[], rows: (rows ?? []) as VariantSlotRow[] };
}

/**
 * Зміна варіанту: сума замовлення зсувається на різницю доплат (якщо сума вже
 * задана). Повертає нову суму або null, якщо суми ще немає.
 */
export function shiftedOrderAmount(
  orderAmount: number | null,
  variants: AlbumVariant[],
  fromId: string | null | undefined,
  toId: string | null | undefined
) {
  if (orderAmount === null || orderAmount === undefined) return null;
  return Math.max(0, orderAmount - variantPrice(variants, fromId) + variantPrice(variants, toId));
}

/** Скільки після «Підтвердити вибір» батьки ще можуть щось змінити. Далі — в роботу. */
export const SELECTION_LOCK_HOURS = 24;
export const SELECTION_LOCKED_MESSAGE = "Вибір уже передано в роботу, зміни закриті. Якщо потрібно щось виправити, напишіть фотографу.";

/**
 * Коли закривається редагування для дитини: 24 год від підтвердження
 * (students.selection_confirmed_at). null/false — ще не підтверджено.
 * Перевіряють усі маршрути, де батьки змінюють вибір, анкету чи побажання.
 */
export function selectionLock(
  confirmedAt: string | null | undefined,
  editUntil?: string | null,
  now = Date.now()
) {
  // Власний термін від адміна (students.edit_until, 0031, розділ «Редагування»)
  // має пріоритет над правилом «24 год від підтвердження».
  if (editUntil) {
    const until = new Date(editUntil).getTime();
    return { locksAt: new Date(until).toISOString(), locked: now >= until };
  }
  if (!confirmedAt) return { locksAt: null, locked: false };
  const at = new Date(confirmedAt).getTime() + SELECTION_LOCK_HOURS * 3_600_000;
  return { locksAt: new Date(at).toISOString(), locked: now >= at };
}

/** Назви фото-місць, де в дитини фото менше, ніж треба за її варіантом альбому. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function missingSlots(supabase: any, studentId: string, albumTypeId: string, variantId: string | null | undefined) {
  const [slotsRes, { rows }, filledRes] = await Promise.all([
    supabase.from("album_type_slots").select("id, kind, label, max_photos").eq("album_type_id", albumTypeId).eq("kind", "photo"),
    loadVariants(supabase, albumTypeId),
    supabase.from("student_slot_photos").select("slot_id").eq("student_id", studentId),
  ]);
  if (slotsRes.error || filledRes.error) throw new Error((slotsRes.error ?? filledRes.error).message);
  const filled = new Map<string, number>();
  for (const f of filledRes.data ?? []) filled.set(f.slot_id, (filled.get(f.slot_id) ?? 0) + 1);
  return ((slotsRes.data ?? []) as (SlotLike & { label: string })[])
    .filter((s) => (filled.get(s.id) ?? 0) < slotCount(s, variantId, rows))
    .map((s) => s.label);
}
