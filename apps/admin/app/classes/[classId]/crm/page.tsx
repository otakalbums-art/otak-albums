import { createSupabaseServerClient } from "@otak/supabase";
import { classTitle, parseQuestions, parseTimeGroups } from "@otak/supabase/cabinet";
import { Card } from "@otak/ui";
import { notFound } from "next/navigation";
import { CrmGrid } from "./crm-grid";
import { ClassSettingsPanel } from "./class-settings-panel";
import { SecurityToggle } from "./security-toggle";
import { HideableBlock } from "@/app/hidden-blocks";

/**
 * CRM-таблиця класу/групи — заміна ручних Google Sheets. Працює одразу після
 * створення класу: список дітей, час зйомки, анкета й оплати не залежать від
 * типу альбому; фото-слоти з'являються, коли тип альбому обрано
 * (налаштовуються на /album-types/[id]/slots).
 */
export default async function ClassCrmPage({ params }: { params: { classId: string } }) {
  const supabase = createSupabaseServerClient();

  const { data: klass } = await supabase
    .from("classes")
    .select(
      "id, name, album_type_id, price_surcharge, shoot_date, time_groups, parent_editing_enabled, questions, phone_check_enabled, schools(name), album_types(name, links_intro)"
    )
    .eq("id", params.classId)
    .maybeSingle();

  if (!klass) notFound();

  const [{ data: albumTypes }, { count: missingPhones }] = await Promise.all([
    supabase.from("album_types").select("id, name, category, price").order("sort_order").order("created_at"),
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("class_id", klass.id)
      .eq("is_staff", false)
      .is("phone", null),
  ]);

  return (
    <Card title={`CRM — ${classTitle((klass as any).schools?.name, klass.name)}`} menu={false}>
      <SecurityToggle
        classId={klass.id}
        initial={!!(klass as any).phone_check_enabled}
        missingPhones={missingPhones ?? 0}
      />
      <HideableBlock id="crm.settings" title="Налаштування класу" barClassName="mb-4">
      <ClassSettingsPanel
        settings={{
          id: klass.id,
          album_type_id: klass.album_type_id,
          price_surcharge: (klass as any).price_surcharge ?? 0,
          shoot_date: klass.shoot_date,
          time_groups: parseTimeGroups(klass.time_groups),
          parent_editing_enabled: klass.parent_editing_enabled,
          questions: parseQuestions(klass.questions),
        }}
        albumTypes={albumTypes ?? []}
      />
      </HideableBlock>
      <HideableBlock id="crm.hint" title="Підказка" barClassName="mb-4">
      <p className="mb-4 text-xs text-ink-soft">
        {klass.album_type_id ? (
          <>
            Тип альбому: <b>{(klass as any).album_types?.name}</b>. Фото-слоти проставляєш, обираючи з уже
            завантажених фото класу.{" "}
          </>
        ) : (
          <>
            Тип альбому ще не обрано — колонки фото з'являться, щойно його оберуть вище.{" "}
          </>
        )}
        Клікни на будь-яку клітинку, щоб змінити. Зміни від батьків з'являються тут автоматично.
        Через 24 години після підтвердження вибору редагування для дитини закривається («В роботі»); щоб відкрити його знову, натисни на цю позначку.
      </p>
      </HideableBlock>
      <CrmGrid
        classId={klass.id}
        title={classTitle((klass as any).schools?.name, klass.name)}
        shootDate={klass.shoot_date}
        linksIntro={(klass as any).album_types?.links_intro ?? null}
        phoneCheckEnabled={!!(klass as any).phone_check_enabled}
      />
    </Card>
  );
}
