import { NextResponse } from "next/server";
import { findOwnChild, loadClassFaces } from "@otak/supabase/faces";
import { fetchAllRows } from "@otak/supabase/paginate";
import { faceContext } from "@/lib/face-access";

/**
 * POST /api/faces/mine { photoIds? } — «Фото моєї дитини» у виборі фото для
 * альбому. Хто дитина, визначаємо самі: обличчя, що найчастіше трапляється на
 * її «Обраному», збереженому виборі й photoIds (щойно обрані, ще не збережені).
 *
 *   { status: "ok", ids }          — фото дитини
 *   { status: "choose", options }  — незрозуміло, хто саме: батьки вибирають обличчя
 *                                    (далі — /api/faces/search)
 *   { status: "empty" }            — немає жодного фото, від якого відштовхнутись
 */
export async function POST(req: Request) {
  const ctx = await faceContext();
  if (!ctx) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
  if (ctx === "closed") return NextResponse.json({ error: "Перегляд фото закритий" }, { status: 403 });
  if (!ctx.childPhotosEnabled) return NextResponse.json({ error: "Пошук фото дитини вимкнено фотографом" }, { status: 403 });
  if (!ctx.consent) return NextResponse.json({ error: "Потрібна згода на пошук за обличчям", needConsent: true }, { status: 403 });

  const { photoIds } = await req.json().catch(() => ({}));
  const { supabase, studentId, classId } = ctx;
  const [favorites, picks, photos, faces] = await Promise.all([
    fetchAllRows<{ photo_id: string }>((from, to) =>
      supabase.from("favorites").select("photo_id").eq("student_id", studentId).order("photo_id").range(from, to)
    ),
    fetchAllRows<{ photo_id: string }>((from, to) =>
      supabase.from("student_slot_photos").select("photo_id").eq("student_id", studentId).order("photo_id").range(from, to)
    ),
    ctx.visiblePhotos(),
    loadClassFaces(supabase, classId),
  ]);
  const own = new Set<string>([...favorites, ...picks].map((r) => r.photo_id));
  if (Array.isArray(photoIds)) for (const id of photoIds.slice(0, 50)) own.add(String(id));

  return NextResponse.json(findOwnChild(photos, faces, [...own]));
}
