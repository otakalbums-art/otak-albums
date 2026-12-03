import { NextResponse } from "next/server";
import { signOriginal } from "@otak/supabase/b2";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";

/**
 * GET /api/photos/[id]/download — оригінал одного файлу (JPEG чи RAW).
 * Перенаправляє на короткоживуче підписане посилання Storage з
 * Content-Disposition: attachment під справжньою назвою файлу.
 * ?inline=1 — відкрити в браузері (кнопка «Відкрити JPEG» у галереї класу).
 */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const inline = new URL(req.url).searchParams.get("inline") === "1";
  const user = await requireAdmin(["crm", "classes"]);
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const service = createSupabaseServiceRoleClient();
  const { data: photo } = await service
    .from("photos")
    .select("filename, storage_path, storage_backend")
    .eq("id", params.id)
    .maybeSingle();
  if (!photo) return NextResponse.json({ error: "Фото не знайдено" }, { status: 404 });

  // Оригінал — у Supabase (свіжий) або в Backblaze B2 (після нічного перенесення).
  const url = await signOriginal(service, photo, { expiresIn: 300, download: !inline }).catch(() => null);
  if (!url) return NextResponse.json({ error: "Не вдалося підготувати файл" }, { status: 500 });
  return NextResponse.redirect(url, 302);
}
