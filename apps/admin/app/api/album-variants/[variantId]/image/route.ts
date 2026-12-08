import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import sharp from "sharp";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";

/**
 * POST /api/album-variants/[variantId]/image (multipart, поле file) — приклад
 * розвороту для спливного вікна в кабінеті батьків. Зменшуємо до 1400 px WebP
 * (легко відкривається на телефоні) і кладемо в бакет photos/_promo/.
 * DELETE — прибрати картинку.
 */
export async function POST(req: Request, { params }: { params: { variantId: string } }) {
  const user = await requireAdmin("album_types");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Оберіть зображення" }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "Зображення до 4 МБ" }, { status: 400 });

  let webp: Buffer;
  try {
    webp = await sharp(Buffer.from(await file.arrayBuffer()), { failOn: "none" })
      .rotate()
      .resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return NextResponse.json({ error: "Не вдалося прочитати зображення (JPEG/PNG/WebP)" }, { status: 400 });
  }

  const service = createSupabaseServiceRoleClient();
  const { data: v } = await service.from("album_variants").select("image_path").eq("id", params.variantId).maybeSingle();
  if (!v) return NextResponse.json({ error: "Варіант не знайдено" }, { status: 404 });
  const path = `_promo/${params.variantId}-${randomUUID()}.webp`;
  const { error } = await service.storage.from("photos").upload(path, webp, { contentType: "image/webp" });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await service.from("album_variants").update({ image_path: path }).eq("id", params.variantId);
  if (v.image_path) await service.storage.from("photos").remove([v.image_path]).catch(() => {});

  const { data: signed } = await service.storage.from("photos").createSignedUrl(path, 3600);
  return NextResponse.json({ ok: true, imagePath: path, url: signed?.signedUrl ?? null });
}

export async function DELETE(_req: Request, { params }: { params: { variantId: string } }) {
  const user = await requireAdmin("album_types");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  const service = createSupabaseServiceRoleClient();
  const { data: v } = await service.from("album_variants").select("image_path").eq("id", params.variantId).maybeSingle();
  await service.from("album_variants").update({ image_path: null }).eq("id", params.variantId);
  if (v?.image_path) await service.storage.from("photos").remove([v.image_path]).catch(() => {});
  return NextResponse.json({ ok: true });
}
