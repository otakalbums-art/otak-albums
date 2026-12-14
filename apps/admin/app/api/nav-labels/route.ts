import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { parseNavLabels } from "@otak/supabase/nav-labels";
import { requireAdmin } from "@/lib/require-admin";

/**
 * PUT /api/nav-labels { labels } — назви кнопок на сайті батьків
 * (packages/supabase/src/nav-labels.ts). Порожня назва — стандартна.
 */
export async function PUT(req: Request) {
  const user = await requireAdmin("nav_buttons");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body?.labels || typeof body.labels !== "object") return NextResponse.json({ error: "Невірний формат" }, { status: 400 });
  const labels = parseNavLabels(body.labels);

  const { error } = await createSupabaseServiceRoleClient()
    .from("global_settings")
    .update({ nav_labels: labels, updated_at: new Date().toISOString() })
    .eq("id", true);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ labels });
}
