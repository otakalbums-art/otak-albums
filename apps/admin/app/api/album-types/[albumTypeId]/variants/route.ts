import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";

/**
 * POST /api/album-types/[albumTypeId]/variants { name } — новий варіант альбому
 * (розширення з доплатою; 0022_album_variants.sql). Кількість фото в місцях —
 * як у базовому, доки не змінити (PATCH /api/album-variants/[variantId]).
 */
export async function POST(req: Request, { params }: { params: { albumTypeId: string } }) {
  const user = await requireAdmin("album_types");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  const { name } = await req.json().catch(() => ({}));
  const label = String(name ?? "").trim().slice(0, 80);
  if (!label) return NextResponse.json({ error: "Вкажіть назву варіанту" }, { status: 400 });

  const service = createSupabaseServiceRoleClient();
  const { data: existing } = await service
    .from("album_variants")
    .select("sort_order")
    .eq("album_type_id", params.albumTypeId);
  const sortOrder = Math.max(0, ...(existing ?? []).map((v) => v.sort_order + 1));
  const { data, error } = await service
    .from("album_variants")
    .insert({ album_type_id: params.albumTypeId, name: label, sort_order: sortOrder })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ variant: data });
}
