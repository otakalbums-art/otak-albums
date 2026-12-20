import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { randomUUID } from "crypto";
import { broadcastClassChange, groupSlots, parseQuestions, parseTimeGroups } from "@otak/supabase/cabinet";
import { requireAdmin } from "@/lib/require-admin";
import { slotKeySlug } from "@/lib/slugify";

const TIME_RE = /^\d{2}:\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * PATCH /api/classes/[classId]/settings — налаштування кабінету батьків.
 * Body (усі поля необов'язкові): { shootDate, timeGroups: [{id?, name, color, start, end, interval}],
 *   parentEditingEnabled, parentGalleryEnabled, parentDownloadEnabled, parentChildPhotosEnabled, priceSurcharge, questions: [{key?, label}], albumTypeId }
 */
export async function PATCH(req: Request, { params }: { params: { classId: string } }) {
  const user = await requireAdmin(["crm", "classes"]);
  if (!user) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });

  const body = await req.json();
  const update: Record<string, unknown> = {};

  if (body.shootDate !== undefined) {
    if (body.shootDate && !DATE_RE.test(body.shootDate)) return NextResponse.json({ error: "Невірна дата" }, { status: 400 });
    update.shoot_date = body.shootDate || null;
  }
  if (body.timeGroups !== undefined) {
    const raw: any[] = Array.isArray(body.timeGroups) ? body.timeGroups : [];
    for (const [i, g] of raw.entries()) {
      const n = i + 1;
      if (!TIME_RE.test(g?.start ?? "") || !TIME_RE.test(g?.end ?? "")) {
        return NextResponse.json({ error: `Група ${n}: вкажіть початок і кінець` }, { status: 400 });
      }
      if (g.start >= g.end) return NextResponse.json({ error: `Група ${n}: початок має бути раніше за кінець` }, { status: 400 });
      const interval = Number(g.interval);
      if (!Number.isInteger(interval) || interval < 1 || interval > 240) {
        return NextResponse.json({ error: `Група ${n}: хвилин на дитину — від 1 до 240` }, { status: 400 });
      }
      if (g.count !== undefined && g.count !== null && g.count !== "") {
        const count = Number(g.count);
        if (!Number.isInteger(count) || count < 1 || count > 300) {
          return NextResponse.json({ error: `Група ${n}: кількість дітей — від 1 до 300` }, { status: 400 });
        }
        const fits = groupSlots({ start: g.start, end: g.end, interval });
        if (fits.length < count) {
          return NextResponse.json(
            { error: `Група ${n}: у ${g.start}–${g.end} по ${interval} хв вміщається лише ${fits.length} дітей` },
            { status: 400 }
          );
        }
      }
    }
    const groups = parseTimeGroups(raw.map((g) => ({ ...g, id: g.id || randomUUID().slice(0, 8) })));
    const sorted = [...groups].sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].start < sorted[i - 1].end) {
        return NextResponse.json(
          { error: `Групи «${sorted[i - 1].name}» і «${sorted[i].name}» перетинаються в часі` },
          { status: 400 }
        );
      }
    }
    if (groups.some((g) => groupSlots(g).length === 0)) {
      return NextResponse.json({ error: "У кожній групі має бути хоча б один слот" }, { status: 400 });
    }
    update.time_groups = groups;
  }
  if (body.albumTypeId !== undefined) update.album_type_id = body.albumTypeId || null;
  if (body.parentEditingEnabled !== undefined) update.parent_editing_enabled = !!body.parentEditingEnabled;
  // «Безпека» (0033): вхід за персональним посиланням лише після номера телефону.
  if (body.phoneCheckEnabled !== undefined) update.phone_check_enabled = !!body.phoneCheckEnabled;
  if (body.parentGalleryEnabled !== undefined) update.parent_gallery_enabled = !!body.parentGalleryEnabled;
  if (body.parentDownloadEnabled !== undefined) update.parent_download_enabled = !!body.parentDownloadEnabled;
  if (body.parentChildPhotosEnabled !== undefined) update.parent_child_photos_enabled = !!body.parentChildPhotosEnabled;
  let surcharge: number | null = null;
  if (body.priceSurcharge !== undefined) {
    surcharge = Number(body.priceSurcharge || 0);
    if (!Number.isInteger(surcharge) || surcharge < 0 || surcharge > 100000) {
      return NextResponse.json({ error: "Надбавка — ціле число гривень від 0" }, { status: 400 });
    }
    update.price_surcharge = surcharge;
  }
  if (body.questions !== undefined) {
    // Ключ питання стабільний (до нього прив'язані відповіді); нове питання отримує ключ з назви.
    const used = new Set<string>();
    const questions = parseQuestions(
      (Array.isArray(body.questions) ? body.questions : []).map((q: any) => ({ key: q?.key || "", label: q?.label ?? "", maxLength: q?.maxLength }))
    ).map((q) => {
      let key = q.key || slotKeySlug(q.label) || "q";
      while (used.has(key)) key = `${key}_2`;
      used.add(key);
      return q.maxLength ? { key, label: q.label, maxLength: q.maxLength } : { key, label: q.label };
    });
    update.questions = questions;
  }

  const service = createSupabaseServiceRoleClient();
  const { data: before } = await service.from("classes").select("price_surcharge").eq("id", params.classId).maybeSingle();
  const { error } = await service.from("classes").update(update as never).eq("id", params.classId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Надбавка змінилась — уже виставлені суми замовлень зсуваємо на різницю
  // (як зі зміною варіанта альбому). «Безкоштовно» і ще без суми — не чіпаємо.
  const delta = surcharge === null ? 0 : surcharge - (before?.price_surcharge ?? 0);
  if (delta) {
    const { data: priced } = await service
      .from("students")
      .select("id, order_amount")
      .eq("class_id", params.classId)
      .neq("order_status", "free")
      .not("order_amount", "is", null);
    for (const s of priced ?? []) {
      await service
        .from("students")
        .update({ order_amount: Math.max(0, Number(s.order_amount) + delta) })
        .eq("id", s.id);
    }
  }

  await broadcastClassChange(params.classId);
  return NextResponse.json({ ok: true });
}
