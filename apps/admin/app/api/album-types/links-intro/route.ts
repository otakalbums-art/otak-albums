import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";

/**
 * PUT /api/album-types/links-intro { albumTypeIds, text } — вступ «Повідомлення з посиланнями»
 * для одного чи кількох типів альбомів одразу (0033). Порожній текст — стандартний.
 */
export async function PUT(req: Request) {
  const user = await requireAdmin("nav_buttons");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const ids: string[] = Array.isArray(body?.albumTypeIds) ? body.albumTypeIds.filter((x: unknown) => typeof x === "string") : [];
  if (!ids.length) return NextResponse.json({ error: "Оберіть хоча б один тип альбому" }, { status: 400 });
  const raw = typeof body?.text === "string" ? body.text.replace(/\r\n/g, "\n").trim() : "";
  if (raw.length > 2000) return NextResponse.json({ error: "Текст задовгий (до 2000 символів)" }, { status: 400 });

  const { error } = await createSupabaseServiceRoleClient()
    .from("album_types")
    .update({ links_intro: raw || null })
    .in("id", ids);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, text: raw || null });
}
