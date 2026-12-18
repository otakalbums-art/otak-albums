import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { groupForTime, isSeniorClass, parseTimeGroups } from "@otak/supabase/cabinet";
import { loadVariants, selectionLock } from "@otak/supabase/album-variants";

/** Київський час «2026-12-08» + «13:42» -> момент у UTC. */
function kyivToDate(date: string, time: string) {
  const naive = new Date(`${date}T${time}:00Z`); // ніби це UTC
  const kyiv = new Date(naive.toLocaleString("en-US", { timeZone: "Europe/Kyiv" }));
  const utc = new Date(naive.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(naive.getTime() - (kyiv.getTime() - utc.getTime()));
}
function addMinutes(time: string, minutes: number) {
  const [h, m] = time.split(":").map(Number);
  const t = h * 60 + m + minutes;
  return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/**
 * GET /api/upsell — що пропонувати батькам у спливному вікні й панелі
 * (варіанти альбому з promote = true, 0022) і з якого моменту: через 1 год
 * після завершення зйомки групи (час останньої дитини в останньому часовому
 * слоті + тривалість слота). Без дати зйомки — не пропонуємо.
 */
export async function GET() {
  const token = cookies().get("otak_session")?.value;
  if (!token) return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
  const supabase = createSupabaseServiceRoleClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, album_variant_id, class_id, selection_confirmed_at, edit_until, classes(name, kind, album_type_id, shoot_date, time_groups, parent_editing_enabled, status)")
    .eq("session_token", token)
    .maybeSingle();
  const klass = (student as any)?.classes;
  if (!student || !klass || klass.status === "archived") return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });

  const { variants } = await loadVariants(supabase, klass.album_type_id);
  const promoted = variants.filter((v) => v.promote && v.enabled !== false);
  if (!promoted.length || !klass.shoot_date) {
    return NextResponse.json({ showAfter: null, offers: [], currentVariantId: student.album_variant_id, editingEnabled: false });
  }

  // Кінець зйомки: найпізніший зайнятий час + тривалість слота його групи.
  const { data: times } = await supabase
    .from("students")
    .select("shoot_time")
    .eq("class_id", student.class_id)
    .not("shoot_time", "is", null)
    .order("shoot_time", { ascending: false })
    .limit(1);
  const last = times?.[0]?.shoot_time ? String(times[0].shoot_time).slice(0, 5) : null;
  const groups = parseTimeGroups(klass.time_groups);
  const endTime = last ? addMinutes(last, groupForTime(groups, last)?.interval ?? 10) : "18:00";
  const showAfter = new Date(kyivToDate(klass.shoot_date, endTime).getTime() + 60 * 60_000);

  const paths = promoted.map((v) => v.image_path).filter((p): p is string => !!p);
  const { data: signed } = paths.length
    ? await supabase.storage.from("photos").createSignedUrls(paths, 3600)
    : { data: [] as { path: string | null; signedUrl: string }[] };
  const urlByPath = new Map((signed ?? []).map((s: any) => [s.path, s.signedUrl]));

  return NextResponse.json({
    showAfter: showAfter.toISOString(),
    offers: promoted.map((v) => ({
      id: v.id,
      name: v.name,
      description: v.description,
      price: v.price,
      imageUrl: v.image_path ? urlByPath.get(v.image_path) ?? null : null,
    })),
    currentVariantId: student.album_variant_id,
    editingEnabled: klass.parent_editing_enabled !== false && !selectionLock(student.selection_confirmed_at, student.edit_until).locked,
    studentId: student.id,
    senior: isSeniorClass(klass.kind, klass.name),
  });
}
