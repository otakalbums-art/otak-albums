import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { parseNavLabels } from "@otak/supabase/nav-labels";
import { Card } from "@otak/ui";
import { requireAdmin } from "@/lib/require-admin";
import { redirect } from "next/navigation";
import { NavLabelsForm } from "./nav-labels-form";

export const dynamic = "force-dynamic";

/** «Кнопки навігації» — назви кнопок на сайті батьків (supabase/migrations/0028_nav_labels.sql). */
export default async function NavButtonsPage() {
  if (!(await requireAdmin("nav_buttons"))) redirect("/no-access");
  const { data, error } = await createSupabaseServiceRoleClient().from("global_settings").select("nav_labels").maybeSingle();

  return (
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
  );
}
