import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";

/** PUT /api/classes/[classId]/crm-columns { hidden: string[] } — приховані колонки CRM «Таблиця» (0032). */
export async function PUT(req: Request, { params }: { params: { classId: string } }) {
  const user = await requireAdmin("crm");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const hidden: string[] = Array.isArray(body.hidden)
    ? [...new Set<string>(body.hidden.filter((k: unknown) => typeof k === "string" && k.length <= 80))].slice(0, 100)
    : [];

  const { error } = await createSupabaseServiceRoleClient()
    .from("classes")
    .update({ crm_hidden_columns: hidden })
    .eq("id", params.classId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
