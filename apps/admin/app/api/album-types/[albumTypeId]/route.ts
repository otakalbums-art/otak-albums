import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";

/**
 * PATCH /api/album-types/[albumTypeId] — редагувати базові поля типу
 * альбому (name/category/sortOrder/pageCount/price/costPrice). Слоти й далі керуються
 * окремо на /album-types/[id]/slots.
 */
export async function PATCH(req: Request, { params }: { params: { albumTypeId: string } }) {
  const user = await requireAdmin("album_types");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const { name, category, sortOrder, position, pageCount, price, costPrice, baseDescription } = await req.json();
  const update: Record<string, unknown> = {};
  if (name !== undefined) {
    if (!name.trim()) return NextResponse.json({ error: "Вкажіть назву типу альбому" }, { status: 400 });
    update.name = name.trim();
  }
  if (category !== undefined) update.category = category?.trim() || null;
  if (sortOrder !== undefined) update.sort_order = sortOrder === "" || sortOrder === null ? 0 : Number(sortOrder);
  if (pageCount !== undefined) update.page_count = pageCount ? Number(pageCount) : null;
  if (price !== undefined) update.price = price ? Number(price) : null;
  if (costPrice !== undefined) update.cost_price = costPrice ? Number(costPrice) : null;
  if (baseDescription !== undefined) update.base_description = String(baseDescription ?? "").trim().slice(0, 300) || null;

  const service = createSupabaseServiceRoleClient();
  const { data: albumType, error } = await service
    .from("album_types")
    .update(update as never)
    .eq("id", params.albumTypeId)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // «Місце в списку»: 1 — перший у своїй категорії, 2 — другий…
  const pos = Number(position);
  if (position !== undefined && position !== null && position !== "" && Number.isFinite(pos)) {
    let q = service.from("album_types").select("id, sort_order").order("sort_order").order("created_at");
    q = albumType.category ? q.eq("category", albumType.category) : q.is("category", null);
    const { data: group } = await q;
    const list = (group ?? []).filter((t) => t.id !== albumType.id);
    const index = Math.max(0, Math.min(list.length, Math.round(pos) - 1));
    list.splice(index, 0, { id: albumType.id, sort_order: albumType.sort_order });
    // Значення sort_order категорії (унікальні, по зростанню); якщо збігаються — розсуваємо.
    const values = (group ?? []).map((t) => t.sort_order).sort((a, b) => a - b);
    for (let i = 1; i < values.length; i++) if (values[i] <= values[i - 1]) values[i] = values[i - 1] + 1;
    await Promise.all(
      list.map((t, i) =>
        t.sort_order === values[i] ? null : service.from("album_types").update({ sort_order: values[i] }).eq("id", t.id)
      )
    );
  }
  return NextResponse.json({ albumType });
}

/**
 * DELETE /api/album-types/[albumTypeId] — видалити тип альбому.
 * Заблоковано (400), поки до нього прив'язаний хоч один клас — так само
 * перевіряється й в UI (кнопка неактивна), тут — захист на бекенді.
 */
export async function DELETE(_req: Request, { params }: { params: { albumTypeId: string } }) {
  const user = await requireAdmin("album_types");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const service = createSupabaseServiceRoleClient();

  const { count } = await service
    .from("classes")
    .select("id", { count: "exact", head: true })
    .eq("album_type_id", params.albumTypeId);

  if (count && count > 0) {
    return NextResponse.json(
      { error: `Не можна видалити — використовується в ${count} ${count === 1 ? "класі" : "класах"}` },
      { status: 400 }
    );
  }

  const { error } = await service.from("album_types").delete().eq("id", params.albumTypeId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
