import { redirect } from "next/navigation";
import { Card } from "@otak/ui";
import { classTitle } from "@otak/supabase/cabinet";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { requireAdmin } from "@/lib/require-admin";
import { ClassFilterChips, matchesClassFilter, parseClassFilter } from "@/lib/class-filters";
import { EditingTable } from "./editing-table";
import { ClassSearch } from "../classes/class-search";

export const dynamic = "force-dynamic";

/**
 * «Редагування» — до якого часу батьки можуть змінювати фото, анкету й
 * побажання: для всього класу або для кожного учня (students.edit_until, 0031).
 */
export default async function EditingPage({ searchParams }: { searchParams: { class?: string; type?: string; q?: string } }) {
  if (!(await requireAdmin("editing"))) redirect("/no-access");
  const service = createSupabaseServiceRoleClient();
  const filter = parseClassFilter(searchParams.type);

  const { data: rawClasses } = await service
    .from("classes")
    .select("id, name, kind, status, parent_editing_enabled, schools(name)")
    .neq("status", "archived");
  const classes = (rawClasses ?? [])
    .map((c: any) => ({ ...c, title: classTitle(c.schools?.name, c.name) as string }))
    .sort((a, b) => a.title.localeCompare(b.title, "uk", { numeric: true }));
  const q = (searchParams.q ?? "").trim();
  const shown = classes.filter(
    (c) => matchesClassFilter(c, filter) && (!q || c.title.toLowerCase().includes(q.toLowerCase()))
  );
  const selected = classes.find((c) => c.id === searchParams.class) ?? null;

  const href = (params: { class?: string | null; type?: string | null }) => {
    const sp = new URLSearchParams();
    const type = params.type === undefined ? filter : params.type;
    const cls = params.class === undefined ? selected?.id : params.class;
    if (type) sp.set("type", type);
    if (cls) sp.set("class", cls);
    if (q) sp.set("q", q);
    const s = sp.toString();
    return s ? `/editing?${s}` : "/editing";
  };

  const { data: students } = selected
    ? await service
        .from("students")
        .select("id, first_name, last_name, is_staff, selection_confirmed_at, edit_until")
        .eq("class_id", selected.id)
        .order("last_name")
        .order("first_name")
    : { data: null };

  return (
    <div className="flex flex-col gap-4">
      <Card title="Редагування" menu={false}>
        <p className="mb-3 text-xs text-ink-soft">
          Стандартно батьки можуть змінювати фото, анкету й побажання ще 24 години після «Підтвердити вибір». Тут можна
          відкрити редагування знову, продовжити або закрити його — для всього класу чи окремих учнів. Самі фото й анкету
          адмін виправляє в CRM класу без участі батьків.
        </p>
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <ClassFilterChips
            current={filter}
            hrefFor={(key) => href({ type: key, class: null })}
            countFor={(key) => classes.filter((c) => matchesClassFilter(c, key)).length}
          />
          <div className="ml-auto">
            <ClassSearch initial={q} />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {shown.map((c) => (
            <a
              key={c.id}
              href={href({ class: c.id })}
              className={`rounded-full border px-3 py-1.5 text-[12.5px] font-semibold ${
                c.id === selected?.id ? "border-purple bg-purple text-white" : "border-line text-ink hover:bg-purple-pale"
              }`}
            >
              {c.title}
            </a>
          ))}
          {shown.length === 0 && <p className="text-sm text-ink-soft">Класів за цим фільтром чи пошуком немає.</p>}
        </div>
      </Card>

      {selected ? (
        <EditingTable
          key={selected.id}
          classId={selected.id}
          classTitle={selected.title}
          classEditingEnabled={selected.parent_editing_enabled !== false}
          students={(students ?? []).map((s: any) => ({
            id: s.id,
            name: `${s.last_name} ${s.first_name}`,
            isStaff: !!s.is_staff,
            confirmedAt: s.selection_confirmed_at,
            editUntil: s.edit_until,
          }))}
        />
      ) : (
        <p className="text-sm text-ink-soft">Оберіть клас або групу вище.</p>
      )}
    </div>
  );
}
