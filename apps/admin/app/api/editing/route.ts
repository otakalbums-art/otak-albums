import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";
import { broadcastClassChange } from "@/lib/class-realtime";

/**
 * POST /api/editing — термін редагування для батьків (students.edit_until, 0031).
 * Body: { classId, studentIds?: string[] (немає — увесь клас), action, until?, hours? }
 *  - until     — відкрито до вказаного моменту (ISO);
 *  - open      — відкрити зараз на hours годин (типово 24);
 *  - close     — закрити зараз;
 *  - reset     — стандартне правило (24 год після «Підтвердити вибір»);
 *  - unconfirm — зняти підтвердження й власний термін (батьки знову обирають і підтверджують).
 */
export async function POST(req: Request) {
  const user = await requireAdmin("editing");
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const classId = typeof body.classId === "string" ? body.classId : null;
  if (!classId) return NextResponse.json({ error: "Не вказано клас" }, { status: 400 });
  const ids: string[] | null = Array.isArray(body.studentIds) ? body.studentIds.filter((x: unknown) => typeof x === "string") : null;
  if (ids && !ids.length) return NextResponse.json({ error: "Не вибрано жодного учня" }, { status: 400 });

  const now = Date.now();
  let update: Record<string, string | null>;
  switch (body.action) {
    case "until": {
      const t = new Date(body.until).getTime();
      if (!Number.isFinite(t)) return NextResponse.json({ error: "Невірна дата" }, { status: 400 });
      update = { edit_until: new Date(t).toISOString() };
      break;
    }
    case "open": {
      const hours = Number(body.hours ?? 24);
      if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 90) return NextResponse.json({ error: "Невірна кількість годин" }, { status: 400 });
      update = { edit_until: new Date(now + hours * 3_600_000).toISOString() };
      break;
    }
    case "close":
      update = { edit_until: new Date(now).toISOString() };
      break;
    case "reset":
      update = { edit_until: null };
      break;
    case "unconfirm":
      update = { edit_until: null, selection_confirmed_at: null };
      break;
    default:
      return NextResponse.json({ error: "Невідома дія" }, { status: 400 });
  }

  const service = createSupabaseServiceRoleClient();
  let q = service.from("students").update(update as never).eq("class_id", classId);
  if (ids) q = q.in("id", ids);
  const { data, error } = await q.select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await broadcastClassChange(classId).catch(() => {});
  return NextResponse.json({ ok: true, count: data?.length ?? 0 });
}
