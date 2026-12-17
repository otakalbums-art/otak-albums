import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";

/** POST /api/finance-settings — перемикач дашборду { confirmedAsPaid }. */
export async function POST(req: Request) {
  const user = await requireAdmin("dashboard");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const { confirmedAsPaid } = await req.json();
  const supabase = createSupabaseServiceRoleClient();
  const { error } = await supabase
    .from("global_settings")
    .update({ finance_confirmed_as_paid: !!confirmedAsPaid, updated_at: new Date().toISOString() })
    .eq("id", true);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
