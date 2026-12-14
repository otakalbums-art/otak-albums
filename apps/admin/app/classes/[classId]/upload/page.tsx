import { classTitle } from "@otak/supabase/cabinet";
import { createSupabaseServerClient } from "@otak/supabase";
import { Card } from "@otak/ui";
import { notFound } from "next/navigation";
import { UploadForm } from "./upload-form";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { loadPhotoCategories } from "@otak/supabase/photo-categories";

/** Завантаження фото для конкретного класу. Категорія обирається вручну під час завантаження. */
export default async function ClassUploadPage({ params }: { params: { classId: string } }) {
  const supabase = createSupabaseServerClient();

  const { data: klass } = await supabase
    .from("classes")
    .select("id, name, schools(name)")
    .eq("id", params.classId)
    .maybeSingle();

  if (!klass) notFound();

  const { data: students } = await supabase
    .from("students")
    .select("id, first_name, last_name")
    .eq("class_id", params.classId)
    .order("last_name");

  return (
    <Card title={`Завантаження фото — ${classTitle((klass as any).schools?.name, klass.name)}`} menu={false}>
      <UploadForm
        classId={klass.id}
        students={students ?? []}
        categories={(await loadPhotoCategories(createSupabaseServiceRoleClient())).map((c) => ({
          value: c.key,
          label: c.key === "personal" ? `${c.label} (для одного учня)` : c.label,
        }))}
      />
    </Card>
  );
}
