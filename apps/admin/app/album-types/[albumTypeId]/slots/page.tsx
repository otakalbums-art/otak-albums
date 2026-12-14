import { createSupabaseServerClient } from "@otak/supabase";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { loadVariants } from "@otak/supabase/album-variants";
import { loadPhotoCategories } from "@otak/supabase/photo-categories";
import { Card } from "@otak/ui";
import { notFound } from "next/navigation";
import { SlotsEditor } from "./slots-editor";
import { VariantsEditor } from "./variants-editor";

export const dynamic = "force-dynamic";

/**
 * Слоти CRM-таблиці для типу альбому — фото-слоти (Портрет 1, фото "куб"...)
 * і текстові слоти (Цитата, Моя мрія...), спільні для всіх класів цього
 * типу альбому, і варіанти альбому (розширення з доплатою, 0022). Заповнення
 * значень — на /classes/[classId]/crm.
 */
export default async function AlbumTypeSlotsPage({ params }: { params: { albumTypeId: string } }) {
  const supabase = createSupabaseServerClient();

  const { data: albumType } = await supabase
    .from("album_types")
    .select("id, name, price, base_description")
    .eq("id", params.albumTypeId)
    .maybeSingle();

  if (!albumType) notFound();

  const { data: slots } = await supabase
    .from("album_type_slots")
    .select("*")
    .eq("album_type_id", params.albumTypeId)
    .order("sort_order");

  const service = createSupabaseServiceRoleClient();
  const categories = (await loadPhotoCategories(service))
    .filter((c) => !c.hidden_from_parents)
    .map((c) => ({ key: c.key, label: c.label }));
  const { variants, rows } = await loadVariants(service, albumType.id);
  const imagePaths = variants.map((v) => v.image_path).filter((p): p is string => !!p);
  const { data: signed } = imagePaths.length
    ? await service.storage.from("photos").createSignedUrls(imagePaths, 3600)
    : { data: [] as { path: string | null; signedUrl: string }[] };
  const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  return (
    <div className="flex flex-col gap-4">
      <Card title={`Слоти CRM — ${albumType.name}`} menu={false}>
        <p className="mb-4 text-xs text-ink-soft">
          Слоти визначають, які фото й текстові поля потрібні на кожного учня для цього типу
          альбому (наприклад, "Портрет 1"/"Портрет 2"/фото студії — для школи; "Портрет 1"/фото
          "куб"/"Моя мрія" — для садочка). Застосовується до всіх класів з цим типом альбому.
        </p>
        <SlotsEditor albumTypeId={albumType.id} initialSlots={slots ?? []} categories={categories} />
      </Card>
      <Card title="Варіанти альбому (розширення)" menu={false}>
        <VariantsEditor
          albumTypeId={albumType.id}
          slots={(slots ?? []) as never}
          variants={variants.map((v) => ({ ...v, imageUrl: v.image_path ? urlByPath.get(v.image_path) ?? null : null }))}
          rows={rows}
          basePrice={albumType.price ?? null}
          baseDescription={albumType.base_description ?? null}
        />
      </Card>
    </div>
  );
}
