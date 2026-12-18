import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { notifyAdmins } from "@otak/push";
import { broadcastClassChange, classTitle } from "@otak/supabase/cabinet";
import { loadVariants, SELECTION_LOCKED_MESSAGE, selectionLock, shiftedOrderAmount } from "@otak/supabase/album-variants";

/**
 * POST /api/album-variant { variantId: string | null } — батьки обирають
 * варіант альбому (розворот тощо, 0022_album_variants.sql) або повертаються
 * до базового. Сума замовлення зсувається на різницю доплат, підтвердження
 * відбору скидається (кількість фото змінилась). Лише поки відкрите
 * «Редагування батьками».
 */
export async function POST(req: Request) {
  const token = cookies().get("otak_session")?.value;
  if (!token) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, first_name, last_name, album_variant_id, order_amount, selection_confirmed_at, edit_until, classes(id, name, schools(name), status, album_type_id, parent_editing_enabled)")
    .eq("session_token", token)
    .maybeSingle();
  const klass = (student as any)?.classes;
  if (!student || !klass || klass.status === "archived") return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
  if (selectionLock(student.selection_confirmed_at, student.edit_until).locked) {
    return NextResponse.json({ error: SELECTION_LOCKED_MESSAGE }, { status: 403 });
  }
  if (klass.parent_editing_enabled === false) {
    return NextResponse.json({ error: "Зміни для групи закриті — зверніться до фотографа" }, { status: 403 });
  }

  const { variantId } = await req.json().catch(() => ({ variantId: undefined }));
  const next = variantId || null;
  const { variants } = await loadVariants(supabase, klass.album_type_id);
  if (next && !variants.some((v) => v.id === next && v.enabled !== false)) return NextResponse.json({ error: "Варіант не знайдено" }, { status: 404 });
  if (next === (student.album_variant_id ?? null)) return NextResponse.json({ ok: true, variantId: next });

  const update: Record<string, unknown> = { album_variant_id: next, selection_confirmed_at: null };
  const amount = shiftedOrderAmount(student.order_amount, variants, student.album_variant_id, next);
  if (amount !== null) update.order_amount = amount;
  const { error } = await supabase.from("students").update(update as never).eq("id", student.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await broadcastClassChange(klass.id);
  const chosen = variants.find((v) => v.id === next);
  await notifyAdmins(supabase, {
    tab: "crm",
    title: chosen ? `Замовлено: ${chosen.name}` : "Батьки скасували розширення альбому",
    body: `${student.last_name} ${student.first_name} (${classTitle(klass.schools?.name, klass.name)})${chosen ? ` — +${chosen.price} ₴` : " — тепер базовий альбом"}`,
    url: `/classes/${klass.id}/crm`,
  }).catch((err) => console.error("[push] album variant:", err));

  return NextResponse.json({ ok: true, variantId: next });
}
