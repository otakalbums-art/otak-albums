import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { classTitle } from "@otak/supabase/cabinet";
import { fetchAllRows } from "@otak/supabase/paginate";
import { b2BucketStats, readB2RunStatus } from "@otak/supabase/b2";
import { requireAdmin } from "@/lib/require-admin";

export const dynamic = "force-dynamic";

/**
 * GET /api/storage/status[?live=1] — стан перенесення оригіналів у Backblaze B2
 * (розділ «Сховище»): скільки файлів уже в B2 і скільки чекає — загалом і по
 * класах, підсумок останньої нічної задачі, обсяг кошика (?live=1 — порахувати
 * наживо, інакше з підсумку нічної задачі).
 */
export async function GET(req: Request) {
  const user = await requireAdmin(["backup", "dashboard"]);
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  const live = new URL(req.url).searchParams.get("live") === "1";
  const service = createSupabaseServiceRoleClient();

  const [rows, { data: classes }, { count: pendingDeletes }, lastRun] = await Promise.all([
    fetchAllRows<{ class_id: string; storage_backend: string; file_kind: string; uploaded_at: string }>((from, to) =>
      service.from("photos").select("class_id, storage_backend, file_kind, uploaded_at").order("id").range(from, to)
    ),
    service.from("classes").select("id, name, status, schools(name)"),
    service.from("b2_pending_deletes").select("path", { count: "exact", head: true }),
    readB2RunStatus(service),
  ]);
  const bucket = live ? await b2BucketStats(service).catch(() => null) : lastRun?.bucket ?? null;

  // «Свіжі» — прийшли менш ніж 30 хв тому: нічна задача їх свідомо не чіпає.
  const freshSince = Date.now() - 30 * 60_000;
  const names = new Map((classes ?? []).map((c: any) => [c.id as string, classTitle(c.schools?.name, c.name)]));
  const byClass = new Map<string, { name: string; b2: number; waiting: number; fresh: number }>();
  // RAW у хмару йдуть одразу при завантаженні; RAW, що ще лежать у Supabase, — старі (до переходу).
  const totals = { b2: 0, waiting: 0, fresh: 0, all: rows.length, rawInSupabase: 0 };
  for (const r of rows) {
    if (r.file_kind !== "jpeg" && r.storage_backend !== "b2") {
      totals.rawInSupabase++;
      totals.all--;
      continue;
    }
    const c = byClass.get(r.class_id) ?? { name: names.get(r.class_id) ?? "—", b2: 0, waiting: 0, fresh: 0 };
    if (r.storage_backend === "b2") {
      c.b2++;
      totals.b2++;
    } else if (new Date(r.uploaded_at).getTime() > freshSince) {
      c.fresh++;
      totals.fresh++;
    } else {
      c.waiting++;
      totals.waiting++;
    }
    byClass.set(r.class_id, c);
  }

  return NextResponse.json({
    totals,
    classes: [...byClass.values()].sort((a, b) => b.waiting + b.fresh - (a.waiting + a.fresh) || a.name.localeCompare(b.name, "uk", { numeric: true })),
    pendingDeletes: pendingDeletes ?? 0,
    lastRun,
    bucket,
    bucketLive: live && !!bucket,
  });
}
