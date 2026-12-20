import { NextResponse } from "next/server";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@otak/supabase/server";

/** PUT /api/admin-prefs { hiddenBlocks } — приховані блоки адмінки поточного адміна (0033). */
export async function PUT(req: Request) {
  const {
    data: { user },
  } = await createSupabaseServerClient().auth.getUser();
  if (!user) return NextResponse.json({ error: "Потрібен вхід" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const list: string[] = Array.isArray(body?.hiddenBlocks)
    ? [...new Set<string>(body.hiddenBlocks.filter((x: unknown) => typeof x === "string" && x.length <= 60))].slice(0, 100)
    : [];

  const { error } = await createSupabaseServiceRoleClient().from("admin_users").update({ hidden_blocks: list }).eq("id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ hiddenBlocks: list });
}
