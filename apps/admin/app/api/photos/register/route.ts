import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { variantPath } from "@otak/supabase/photo-variants";
import { requireAdmin } from "@/lib/require-admin";
import { loadPhotoCategories } from "@otak/supabase/photo-categories";
import { detectFileType } from "@/lib/file-type";
import { uploadVariants } from "@/lib/photo-variants-gen";
import { b2ObjectSize } from "@otak/supabase/b2";


/**
 * POST /api/photos/register — файл уже лежить у Storage (браузер завантажив
 * його напряму за посиланням з /api/photos/upload-urls); тут — запис у
 * таблицю photos, а для JPEG ще мініатюра й preview.
 *
 * Body: { classId, path, filename, category, studentId? }
 * Той самий кадр (назва + клас + категорія) уже є — замінюємо файл у записі
 * (обране й CRM-вибір зберігаються), як і FTP-приймач.
 */
export async function POST(req: Request) {
  const user = await requireAdmin("classes");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const { classId, path, filename, category, studentId } = await req.json();
  const fileType = detectFileType(filename ?? "");
  const service = createSupabaseServiceRoleClient();
  const categoryKeys = (await loadPhotoCategories(service)).map((c) => c.key);
  if (!classId || !path || !fileType || !categoryKeys.includes(category)) {
    return NextResponse.json({ error: "Невірний запит" }, { status: 400 });
  }
  // Шлях має належати саме цьому класу й категорії (його видав upload-urls).
  if (!path.startsWith(`${classId}/${category}/`)) {
    return NextResponse.json({ error: "Невірний шлях файлу" }, { status: 400 });
  }

  // RAW лежить одразу в хмарі (Backblaze B2) — перевіряємо, що файл справді туди дійшов.
  const inB2 = fileType !== "jpeg";
  if (inB2 && !(await b2ObjectSize(service, path))) {
    return NextResponse.json({ error: "Файл не знайдено в хмарі — спробуйте завантажити ще раз" }, { status: 400 });
  }

  if (fileType === "jpeg") {
    const { data: blob, error } = await service.storage.from("photos").download(path);
    if (error || !blob) return NextResponse.json({ error: "Файл не знайдено у сховищі" }, { status: 400 });
    await uploadVariants(service, path, new Uint8Array(await blob.arrayBuffer()));
  }

  const { data: existing } = await service
    .from("photos")
    .select("id, storage_path")
    .eq("class_id", classId)
    .eq("category", category)
    .eq("filename", filename)
    .order("uploaded_at", { ascending: false })
    .limit(1);
  const previous = existing?.[0];

  if (previous) {
    const { error } = await service
      .from("photos")
      .update({ storage_path: path, file_type: fileType as never, uploaded_at: new Date().toISOString() })
      .eq("id", previous.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    // Тригер бази при зміні файлу ставить 'supabase' (і ставить стару хмарну копію в чергу на видалення) —
    // для RAW, що вже лежить у хмарі, окремим кроком позначаємо 'b2'.
    if (inB2) await service.from("photos").update({ storage_backend: "b2" }).eq("id", previous.id);
    const old = [
      previous.storage_path,
      variantPath(previous.storage_path, "thumb"),
      variantPath(previous.storage_path, "preview"),
      variantPath(previous.storage_path, "tiny"),
    ];
    await service.storage.from("photos").remove(old.filter((p): p is string => !!p && p !== path));
  } else {
    const { error } = await service.from("photos").insert({
      class_id: classId,
      storage_path: path,
      filename,
      file_type: fileType as never,
      category,
      student_id: studentId ?? null,
      storage_backend: inB2 ? "b2" : "supabase",
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, replaced: !!previous });
}
