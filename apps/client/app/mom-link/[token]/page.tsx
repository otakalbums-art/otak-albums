import { classTitle } from "@otak/supabase/cabinet";
import { createSupabaseServiceRoleClient } from "@otak/supabase";
import { PhotoTile } from "@otak/ui";
import { notFound } from "next/navigation";
import { hiddenCategoryKeys, inList } from "@otak/supabase/photo-categories";
import { fetchAllRows } from "@otak/supabase/paginate";
import { signPhotoUrls } from "@otak/supabase/photo-variants";

// Ця сторінка не викликає cookies()/headers() ніде (сервісний ключ, не
// студентська сесія), тож без цього Next.js вважав би її статичною —
// force-dynamic про всяк випадок, хоча справжній фікс кешування застарілих
// даних supabase-js — у createSupabaseServiceRoleClient (packages/supabase/src/server.ts).
export const dynamic = "force-dynamic";

/**
 * Публічна сторінка перегляду за "посиланням для мам".
 * Доступ БЕЗ входу за прізвищем/іменем — лише за токеном у URL.
 * Сервер перевіряє: чи не спливла expires_at, чи is_active=true (локальне
 * вимкнення), і чи не встановлено global_settings.mom_links_globally_disabled.
 */
export default async function MomLinkPage({ params }: { params: { token: string } }) {
  const supabase = createSupabaseServiceRoleClient();

  const { data: link } = await supabase
    .from("mom_links")
    .select("*, classes(name, status, schools(name))")
    .eq("token", params.token)
    .single();

  const { data: settings } = await supabase
    .from("global_settings")
    .select("mom_links_globally_disabled")
    .single();

  if (!link) return notFound();

  const expired = new Date(link.expires_at) < new Date();
  // Архівний клас — посилання не працюють, дані класу лише збережені.
  const disabled =
    !link.is_active || settings?.mom_links_globally_disabled || (link as any).classes?.status === "archived";

  if (expired || disabled) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-line bg-card p-8 text-center shadow-card">
        <h1 className="mb-2 text-lg font-bold">Посилання більше не активне</h1>
        <p className="text-sm text-ink-soft">
          Термін дії цього посилання для перегляду завершився, або доступ був вимкнений
          адміністратором. Зверніться до відповідальної особи класу за новим посиланням.
        </p>
      </div>
    );
  }

  const hidden = await hiddenCategoryKeys(supabase);
  const photos = await fetchAllRows((from, to) => {
    let q = supabase
      .from("photos")
      .select("id, filename, storage_path")
      .eq("class_id", link.class_id)
      .eq("file_type", "jpeg");
    if (hidden.length) q = q.not("category", "in", inList(hidden));
    return q.order("uploaded_at", { ascending: false }).order("id").range(from, to);
  });

  const paths = (photos ?? []).map((p: any) => p.storage_path);
  // Мініатюри пачками (ліміт Supabase — 1000 шляхів на запит), з фолбеком на оригінал.
  const urlByPath = await signPhotoUrls(supabase, paths, "thumb");

  return (
    <div>
      <h1 className="text-lg font-bold">
        Перегляд фото — {classTitle(link.classes?.schools?.name, link.classes?.name)}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        Публічний перегляд без входу. Активний до{" "}
        {new Date(link.expires_at).toLocaleString("uk-UA")}.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(photos ?? []).map((photo: any) => (
          <PhotoTile
            key={photo.id}
            filename={photo.filename}
            thumbnailUrl={urlByPath.get(photo.storage_path) as string | undefined}
          />
        ))}
      </div>

      {(photos ?? []).length === 0 && (
        <p className="mt-6 text-center text-sm text-ink-soft">Фото ще не завантажені.</p>
      )}
    </div>
  );
}
