import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { parseNavLabels } from "@otak/supabase/nav-labels";
import { Card } from "@otak/ui";
import { requireAdmin } from "@/lib/require-admin";
import { redirect } from "next/navigation";
import { NavLabelsForm } from "./nav-labels-form";
import { LinksIntroForm } from "./links-intro-form";

export const dynamic = "force-dynamic";

/** «Кнопки та тексти» — назви кнопок на сайті батьків (0028) і тексти повідомлень за типом альбому (0033). */
export default async function NavButtonsPage() {
  if (!(await requireAdmin("nav_buttons"))) redirect("/no-access");
  const db = createSupabaseServiceRoleClient();
  const [{ data, error }, { data: types, error: typesError }] = await Promise.all([
    db.from("global_settings").select("nav_labels").maybeSingle(),
    db.from("album_types").select("id, name, links_intro").order("name"),
  ]);

  return (
    <div className="flex flex-col gap-4">
    <Card title="Кнопки навігації" menu={false}>
      <p className="mb-4 text-xs text-ink-soft">
        Назви кнопок на сайті батьків та учнів. Старші класи — це 9, 10 і 11 (платформа дивиться на число на початку назви
        класу), усі інші класи й групи садочка бачать другу назву.
      </p>
      {error ? (
        <p className="text-sm text-warn">Не вдалося завантажити назви — оновіть сторінку.</p>
      ) : (
        <NavLabelsForm initial={parseNavLabels(data?.nav_labels)} />
      )}
    </Card>
    <Card title="Текст повідомлення з посиланнями" menu={false}>
      <p className="mb-4 text-xs text-ink-soft">
        Вступ, з якого починається «Повідомлення з посиланнями» в CRM класу. Можна задати окремо для кожного типу альбому
        або одразу однаковий для кількох.
      </p>
      {typesError ? (
        <p className="text-sm text-warn">Не вдалося завантажити типи альбомів — оновіть сторінку.</p>
      ) : (
        <LinksIntroForm types={(types ?? []) as any} />
      )}
    </Card>
    </div>
  );
}
