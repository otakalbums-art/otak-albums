import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";

/**
 * PATCH /api/album-variants/[variantId]
 *   { name?, description?, price?, promote?, sortOrder?, counts?: { [slotId]: number | null } }
 *   counts — кількість фото в місці для цього варіанту; null — як у базовому.
 * DELETE — видалити варіант (у дітей з ним стане базовий альбом).
 */
export async function PATCH(req: Request, { params }: { params: { variantId: string } }) {
  const user = await requireAdmin("album_types");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const service = createSupabaseServiceRoleClient();

  const update: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = String(body.name).trim().slice(0, 80);
    if (!name) return NextResponse.json({ error: "Вкажіть назву варіанту" }, { status: 400 });
    update.name = name;
  }
  if (body.description !== undefined) update.description = String(body.description ?? "").trim().slice(0, 300) || null;
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) return NextResponse.json({ error: "Невірна доплата" }, { status: 400 });
    update.price = Math.round(price);
  }
  if (body.promote !== undefined) update.promote = !!body.promote;
  if (body.sortOrder !== undefined) update.sort_order = Number(body.sortOrder) || 0;
  if (Object.keys(update).length) {
    const { error } = await service.from("album_variants").update(update as never).eq("id", params.variantId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  if (body.counts && typeof body.counts === "object") {
    for (const [slotId, raw] of Object.entries(body.counts as Record<string, unknown>)) {
      if (raw === null || raw === "") {
        await service.from("album_variant_slots").delete().eq("variant_id", params.variantId).eq("slot_id", slotId);
      } else {
        const count = Math.max(0, Math.min(50, Math.round(Number(raw) || 0)));
        const { error } = await service
          .from("album_variant_slots")
          .upsert({ variant_id: params.variantId, slot_id: slotId, photo_count: count }, { onConflict: "variant_id,slot_id" });
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      }
    }
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: { variantId: string } }) {
  const user = await requireAdmin("album_types");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  const service = createSupabaseServiceRoleClient();
  const { data: v } = await service.from("album_variants").select("image_path").eq("id", params.variantId).maybeSingle();
  const { error } = await service.from("album_variants").delete().eq("id", params.variantId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (v?.image_path) await service.storage.from("photos").remove([v.image_path]).catch(() => {});
  return NextResponse.json({ ok: true });
}
