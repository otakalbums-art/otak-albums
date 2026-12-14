/**
 * З яких категорій фото можна обирати для кожного фото-місця
 * (album_type_slots.photo_categories, 0027). Порожній список — з усіх фото:
 * або так налаштовано, або в класу ще немає жодного фото з потрібних категорій
 * (напр. куб знімали до появи категорії) — інакше батьки не мали б з чого обрати.
 */
export async function slotCategories(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  classId: string,
  slots: { id: string; photo_categories?: string[] | null }[],
  hidden: string[]
): Promise<Map<string, string[]>> {
  const wanted = [...new Set(slots.flatMap((s) => s.photo_categories ?? []))].filter((k) => !hidden.includes(k));
  const present = new Set<string>();
  await Promise.all(
    wanted.map(async (key) => {
      const { data, error } = await supabase
        .from("photos")
        .select("id")
        .eq("class_id", classId)
        .eq("file_type", "jpeg")
        .eq("category", key)
        .limit(1);
      if (error) throw new Error(error.message);
      if (data?.length) present.add(key);
    })
  );
  return new Map(slots.map((s) => [s.id, (s.photo_categories ?? []).filter((k) => present.has(k))]));
}
