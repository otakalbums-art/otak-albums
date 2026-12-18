import { createHash } from "crypto";
import { selectionLock } from "@otak/supabase/album-variants";
import { loadNavLabel } from "@otak/supabase/nav-labels";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { inList, loadPhotoCategories } from "@otak/supabase/photo-categories";
import { isSeniorClass } from "@otak/supabase/cabinet";
import { fetchAllRows } from "@otak/supabase/paginate";

export type GalleryRow = {
  id: string;
  filename: string;
  storage_path: string;
  category: string;
  is_favorite: boolean;
  /** Коментар батьків цієї дитини до фото (0021_photo_comments.sql), до 100 символів. */
  comment: string | null;
};

/**
 * Стан галереї без самих фото: учень, перемикачі адміна, категорії, його
 * обране й коментарі, та version — «відбиток» усього, що видно в галереї.
 * Чи змінились фото класу, каже лічильник gallery_revisions
 * (0025_gallery_revisions.sql, тригери на photos), тож тисячі рядків photos
 * тут не читаються: /api/photos/version опитують раз на кілька секунд.
 */
export async function loadGalleryState(sessionToken: string) {
  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, class_id, face_search_consent_at, selection_confirmed_at, edit_until, classes(name, kind, parent_gallery_enabled, parent_download_enabled, parent_editing_enabled, schools(name))")
    .eq("session_token", sessionToken)
    .single();
  if (!student) return null;

  const studentClass = (student as any).classes;
  const classInfo = { name: studentClass?.name ?? "", schoolName: studentClass?.schools?.name ?? "", senior: isSeniorClass(studentClass?.kind, studentClass?.name) };
  // Перемикачі адміна для класу (supabase/migrations/0017_parent_access_flags.sql).
  const galleryEnabled = studentClass?.parent_gallery_enabled !== false;
  const downloadEnabled = galleryEnabled && studentClass?.parent_download_enabled !== false;
  const faceConsent = !!(student as any).face_search_consent_at;
  // Коментарі до фото — як і решта змін батьків, лише поки адмін не закрив редагування
  // і вибір не передано в роботу (24 год після підтвердження).
  const commentsEnabled = studentClass?.parent_editing_enabled !== false && !selectionLock(student.selection_confirmed_at, student.edit_until).locked;

  const [categories, revision, favorites, comments] = await Promise.all([
    loadPhotoCategories(supabase),
    supabase.from("gallery_revisions").select("rev").eq("class_id", student.class_id).maybeSingle(),
    fetchAllRows<{ photo_id: string }>((from, to) =>
      supabase.from("favorites").select("photo_id").eq("student_id", student.id).order("photo_id").range(from, to)
    ),
    fetchAllRows<{ photo_id: string; comment: string }>((from, to) =>
      supabase.from("photo_comments").select("photo_id, comment").eq("student_id", student.id).order("photo_id").range(from, to)
    ),
  ]);
  // Помилка, а не «нічого немає»: інакше відбиток хибно змінився б і галерея тягнула б увесь список.
  if (revision.error) throw new Error(revision.error.message);

  const hash = createHash("sha1");
  hash.update(
    JSON.stringify([
      galleryEnabled,
      downloadEnabled,
      faceConsent,
      commentsEnabled,
      classInfo.name,
      classInfo.schoolName,
      student.class_id,
      revision.data?.rev ?? 0,
      categories.map((c) => [c.key, c.label, c.hidden_from_parents]),
      favorites.map((f) => f.photo_id),
      comments.map((c) => [c.photo_id, c.comment]),
    ])
  );

  return {
    supabase,
    studentId: student.id as string,
    classId: student.class_id as string,
    classInfo,
    galleryEnabled,
    downloadEnabled,
    faceConsent,
    commentsEnabled,
    categories,
    favoriteIds: new Set(favorites.map((f) => f.photo_id)),
    commentByPhoto: new Map(comments.map((c) => [c.photo_id, c.comment])),
    version: hash.digest("hex").slice(0, 16),
  };
}

/**
 * Повні дані галереї для /api/photos. Відбиток береться ДО читання фото: якщо
 * фото додасться під час запиту, наступна перевірка це побачить.
 */
export async function loadGallery(sessionToken: string) {
  const state = await loadGalleryState(sessionToken);
  if (!state) return null;
  const { supabase, classId, categories, favoriteIds, commentByPhoto } = state;

  // Назву кнопки читаємо лише тут, а не в частій перевірці версії.
  const findLabel = await loadNavLabel(supabase, "findChild", state.classInfo.senior);
  let rows: GalleryRow[] = [];
  // Перегляд закрито — фото й «Обране» лише приховуємо, у базі все лишається.
  if (state.galleryEnabled) {
    const hidden = categories.filter((c) => c.hidden_from_parents).map((c) => c.key);
    // Сторінками: Supabase віддає максимум 1000 рядків за запит.
    const photos = await fetchAllRows<any>((from, to) => {
      let q = supabase
        .from("photos")
        .select("id, filename, storage_path, category")
        .eq("class_id", classId)
        .eq("file_type", "jpeg");
      if (hidden.length) q = q.not("category", "in", inList(hidden));
      return q.order("uploaded_at", { ascending: false }).order("id").range(from, to);
    });
    rows = photos.map((p) => ({
      id: p.id,
      filename: p.filename,
      storage_path: p.storage_path,
      category: p.category,
      is_favorite: favoriteIds.has(p.id),
      comment: commentByPhoto.get(p.id) ?? null,
    }));
  }
  return { ...state, findLabel, rows };
}
