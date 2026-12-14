import { classTitle } from "@otak/supabase/cabinet";
import { createSupabaseServerClient } from "@otak/supabase";
import { Card } from "@otak/ui";
import { notFound } from "next/navigation";
import { PhotosGallery } from "./photos-gallery";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { loadPhotoCategories } from "@otak/supabase/photo-categories";

/**
 * Галерея фото класу для адмінки — на відміну від учнівської
 * (apps/client/app/gallery), показує і JPEG, і RAW (docs/camera-ftp-ingest.md).
 */
export default async function ClassPhotosPage({ params }: { params: { classId: string } }) {
  const supabase = createSupabaseServerClient();

  const { data: klass } = await supabase
    .from("classes")
    .select("id, name, schools(name)")
    .eq("id", params.classId)
    .maybeSingle();

  if (!klass) notFound();

  return (
    <Card title={`Фото — ${classTitle((klass as any).schools?.name, klass.name)}`} menu={false}>
      <PhotosGallery
        classId={klass.id}
        categories={(await loadPhotoCategories(createSupabaseServiceRoleClient())).map((c) => ({ key: c.key, label: c.label }))}
      />
    </Card>
  );
}
