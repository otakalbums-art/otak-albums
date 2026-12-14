"use client";

import { useMemo, useState } from "react";
import { Button } from "@otak/ui";
import { Check, Heart, Loader2, Maximize2, ScanFace } from "lucide-react";
import { PhotoViewer } from "../gallery/photo-viewer";
import { ConsentModal, FacePickerModal, FaceSearchButton } from "../gallery/face-search";

type Photo = { id: string; filename: string; category?: string; url: string | null; previewUrl?: string };
type Tab = "favorites" | "child" | "all";
type FaceOption = { photoId: string; faceIndex: number; box: number[] };

/**
 * Модалка вибору фото для слота альбому. Дві вкладки: «Обране» (сердечка
 * учня, вже завантажені на сторінці) і «Усі фото» (уся галерея класу —
 * завантажується батьківською сторінкою при першому відкритті, allPhotos =
 * null, поки вантажиться). Вибір спільний для обох вкладок.
 */
export function PhotoPicker({
  slotLabel,
  maxPhotos,
  positionLabels = [],
  categories = [],
  categoryLabels = [],
  favorites: allFavorites,
  allPhotos: classPhotos,
  fullscreenEnabled,
  senior,
  findLabel,
  childPhotosEnabled,
  childIds,
  onChildIds,
  initialPhotoIds,
  onSave,
  onClose,
}: {
  slotLabel: string;
  maxPhotos: number;
  /** Що означає кожна позиція по черзі вибору («1 сторінка з текстом» …). */
  positionLabels?: string[];
  /** Категорії, з яких обирають для цього місця (0027); порожньо — з усіх фото. */
  categories?: string[];
  categoryLabels?: string[];
  favorites: Photo[];
  allPhotos: Photo[] | null;
  /** Чи можна відкрити фото на весь екран (адмін міг вимкнути разом із завантаженням). */
  fullscreenEnabled: boolean;
  /** 9–11 клас: «мої фото» замість «фото моєї дитини». */
  senior: boolean;
  /** Назва кнопки пошуку за обличчям — з адмінки («Кнопки навігації»). */
  findLabel: string;
  /** Вкладка «Фото моєї дитини» — адмін вимикає її для класу (0026). */
  childPhotosEnabled: boolean;
  /** Знайдені фото дитини; null — ще не шукали. */
  childIds: string[] | null;
  onChildIds: (ids: string[]) => void;
  initialPhotoIds: string[];
  onSave: (photoIds: string[]) => Promise<void>;
  onClose: () => void;
}) {
  // Для портретів — лише портрети, для куба — лише куб… Уже збережений вибір
  // показуємо завжди, інакше його не можна було б зняти.
  const [favorites, allPhotos] = useMemo(() => {
    const fits = (p: Photo) =>
      !categories.length || categories.includes(p.category ?? "") || initialPhotoIds.includes(p.id);
    return [allFavorites.filter(fits), classPhotos?.filter(fits) ?? null];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allFavorites, classPhotos, categories.join(), initialPhotoIds.join()]);
  const [selected, setSelected] = useState<string[]>(initialPhotoIds);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(favorites.length > 0 ? "favorites" : "all");

  function toggle(photoId: string) {
    setSelected((prev) => {
      if (prev.includes(photoId)) return prev.filter((id) => id !== photoId);
      if (prev.length >= maxPhotos) return maxPhotos === 1 ? [photoId] : prev;
      return [...prev, photoId];
    });
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await onSave(selected);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не вдалося зберегти");
    }
    setSaving(false);
  }

  const favoriteIds = new Set(favorites.map((p) => p.id));
  const childPhotos = useMemo(() => {
    if (!childIds || !allPhotos) return null;
    const ids = new Set(childIds);
    return allPhotos.filter((p) => ids.has(p.id));
  }, [childIds, allPhotos]);
  const list = tab === "favorites" ? favorites : tab === "child" ? childPhotos : allPhotos;

  // «Фото моєї дитини»: дитину визначає сервер за обраним і вибором для альбому;
  // якщо неясно, хто це, — питаємо батьків (options).
  const [childBusy, setChildBusy] = useState(false);
  const [childNote, setChildNote] = useState<string | null>(null);
  const [askConsent, setAskConsent] = useState(false);
  const [options, setOptions] = useState<FaceOption[] | null>(null);

  async function post(url: string, body?: unknown) {
    try {
      const res = await fetch(url, { method: "POST", body: JSON.stringify(body ?? {}) });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, data };
    } catch {
      return { ok: false, data: { error: "Немає зв'язку — спробуйте ще раз" } as any };
    }
  }
  async function findChild() {
    setChildBusy(true);
    setChildNote(null);
    const { ok, data } = await post("/api/faces/mine", { photoIds: selected });
    setChildBusy(false);
    if (data.needConsent) return setAskConsent(true);
    if (!ok) return setChildNote(data.error ?? "Не вдалося знайти фото");
    if (data.status === "ok") onChildIds(data.ids);
    else if (data.status === "choose") setOptions(data.options);
    else
      setChildNote(
        senior
          ? fullscreenEnabled
            ? `Спершу покажіть, хто ви: у вкладці «Усі фото» відкрийте будь-яке своє фото на весь екран і натисніть «${findLabel}».`
            : "Спершу позначте сердечком у галереї або оберіть в «Усі фото» хоча б одне своє фото й поверніться сюди."
          : fullscreenEnabled
          ? `Спершу покажіть, хто ваша дитина: у вкладці «Усі фото» відкрийте будь-яке її фото на весь екран і натисніть «${findLabel}».`
          : "Спершу позначте сердечком у галереї або оберіть в «Усі фото» хоча б одне фото вашої дитини й поверніться сюди.",
      );
  }
  async function agree() {
    setChildBusy(true);
    const { ok } = await post("/api/faces/consent");
    setChildBusy(false);
    setAskConsent(false);
    if (!ok) return setChildNote("Не вдалося зберегти згоду — спробуйте ще раз.");
    await findChild();
  }
  async function chooseFace(option: FaceOption) {
    setChildBusy(true);
    const { ok, data } = await post("/api/faces/search", { photoId: option.photoId, faceIndex: option.faceIndex });
    setChildBusy(false);
    setOptions(null);
    if (ok) onChildIds(data.ids ?? []);
    else setChildNote(data.error ?? "Не вдалося знайти фото");
  }
  function openChildTab() {
    setTab("child");
    if (!childIds && !childBusy) findChild();
  }

  // Перегляд на весь екран: той самий переглядач, що в галереї, у порядку сітки.
  const [openId, setOpenId] = useState<string | null>(null);
  const viewerPhotos = useMemo(() => {
    // В «Обраному» є лише мініатюри — якісний перегляд беремо зі списку всіх фото.
    const previews = new Map((allPhotos ?? []).map((p) => [p.id, p.previewUrl]));
    return (list ?? []).map((p) => ({
      id: p.id,
      filename: p.filename,
      thumbnailUrl: p.url ?? undefined,
      previewUrl: p.previewUrl ?? previews.get(p.id),
      is_favorite: false,
    }));
  }, [list, allPhotos]);
  const openIndex = openId ? viewerPhotos.findIndex((p) => p.id === openId) : -1;

  function pickButton(photoId: string) {
    const position = selected.indexOf(photoId);
    const chosen = position >= 0;
    const full = !chosen && maxPhotos > 1 && selected.length >= maxPhotos;
    const label = chosen && maxPhotos > 1 ? positionLabels[position] || `Фото ${position + 1}` : null;
    return (
      <button
        onClick={() => toggle(photoId)}
        disabled={full}
        className={`inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-bold ${
          chosen ? "bg-white text-purple-deep" : "bg-purple text-white disabled:bg-white/10 disabled:text-white/60"
        }`}
      >
        {chosen && <Check className="h-4 w-4" strokeWidth={3} />}
        {chosen
          ? `Обрано${label ? ` · ${label}` : ""}`
          : full
            ? `Уже обрано ${selected.length} з ${maxPhotos}`
            : "Обрати це фото"}
      </button>
    );
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[85vh] w-full max-w-[720px] flex-col rounded-2xl border border-line bg-card p-4 shadow-card"
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold">
              {slotLabel} — обери {maxPhotos === 1 ? "фото" : `${maxPhotos} фото`}
            </h3>
            <span className="shrink-0 text-xs text-ink-soft">
              {selected.length}/{maxPhotos}
            </span>
          </div>

          {positionLabels.some(Boolean) && (
            <ol className="mb-3 flex flex-wrap gap-1.5 text-[11px]">
              {Array.from({ length: maxPhotos }, (_, i) => (
                <li
                  key={i}
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 ${
                    selected[i] ? "bg-purple-pale text-purple-deep" : "bg-page text-ink-soft"
                  }`}
                >
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-purple text-[9px] font-bold text-white">
                    {i + 1}
                  </span>
                  {positionLabels[i] || `Фото ${i + 1}`}
                </li>
              ))}
            </ol>
          )}

          <div className="mb-3 flex max-w-full flex-wrap gap-[3px] self-start rounded-[9px] border border-line bg-page p-[3px]">
            <button
              onClick={() => setTab("favorites")}
              className={`inline-flex items-center gap-1 rounded-[6px] px-3.5 py-[7px] text-xs font-semibold ${
                tab === "favorites" ? "bg-purple-pale text-purple-deep" : "text-ink-soft"
              }`}
            >
              <Heart className="h-3.5 w-3.5" /> Обране ({favorites.length})
            </button>
            {childPhotosEnabled && (
              <button
                onClick={openChildTab}
                className={`inline-flex items-center gap-1 rounded-[6px] px-3.5 py-[7px] text-xs font-semibold ${
                  tab === "child" ? "bg-purple-pale text-purple-deep" : "text-ink-soft"
                }`}
              >
                <ScanFace className="h-3.5 w-3.5" /> {senior ? "Мої фото" : "Фото моєї дитини"}{childPhotos ? ` (${childPhotos.length})` : ""}
              </button>
            )}
            <button
              onClick={() => setTab("all")}
              className={`rounded-[6px] px-3.5 py-[7px] text-xs font-semibold ${
                tab === "all" ? "bg-purple-pale text-purple-deep" : "text-ink-soft"
              }`}
            >
              Усі фото{allPhotos ? ` (${allPhotos.length})` : ""}
            </button>
          </div>

          {categoryLabels.length > 0 && (
            <p className="mb-2 text-[11.5px] text-ink-soft">
              Для цього місця показуємо лише: <b className="text-ink">{categoryLabels.join(", ")}</b>
            </p>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === "child" && childPhotos && childPhotos.length > 0 && (
              <p className="mb-2 text-[11px] text-ink-soft">
                Знайдено автоматично за обличчям — інколи може показати зайве фото або пропустити потрібне.
                {fullscreenEnabled &&
                  (senior
                    ? ` Якщо це не ви, відкрийте своє фото на весь екран у «Усі фото» й натисніть «${findLabel}».`
                    : ` Якщо це не ваша дитина, відкрийте її фото на весь екран у «Усі фото» й натисніть «${findLabel}».`)}
              </p>
            )}
            {tab === "child" && !childIds ? (
              childBusy ? (
                <p className="flex items-center gap-2 text-sm text-ink-soft">
                  <Loader2 className="h-4 w-4 animate-spin" /> {senior ? "Шукаємо ваші фото…" : "Шукаємо фото вашої дитини…"}
                </p>
              ) : (
                <div className="text-sm text-ink-soft">
                  <p>
                    {childNote ??
                      (senior
                        ? "Покажемо всі ваші фото, знайдені за обличчям."
                        : "Покажемо всі фото вашої дитини, знайдені за обличчям.")}
                  </p>
                  <Button size="sm" className="mt-3 w-auto" onClick={findChild}>
                    {childNote ? "Спробувати ще раз" : "Знайти фото"}
                  </Button>
                </div>
              )
            ) : list === null ? (
              <p className="text-sm text-ink-soft">Завантажуємо фото…</p>
            ) : list.length === 0 ? (
              <p className="text-sm text-ink-soft">
                {tab === "favorites" && allFavorites.length > 0 ? (
                  "Серед обраного немає фото, які підходять для цього місця. Оберіть у вкладці «Усі фото»."
                ) : tab === "child" ? (
                  "Серед знайдених фото немає таких, що підходять для цього місця. Перегляньте вкладку «Усі фото»."
                ) : tab === "favorites" ? (
                  <>
                    Тут поки порожньо — познач фото сердечком{" "}
                    <Heart className="inline h-3 w-3 -translate-y-px fill-purple text-purple" /> в галереї або обери у
                    вкладці «Усі фото».
                  </>
                ) : (
                  "Фото ще не завантажені."
                )}
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {list.map((p) => {
                  const isSelected = selected.includes(p.id);
                  return (
                    <div key={p.id} className="relative">
                      <button
                        onClick={() => toggle(p.id)}
                        onContextMenu={(e) => e.preventDefault()}
                        onDragStart={(e) => e.preventDefault()}
                        className={`relative block aspect-[4/5] w-full select-none overflow-hidden rounded-[9px] border-2 bg-gradient-to-br from-purple-pale to-purple-soft transition-colors [-webkit-touch-callout:none] ${
                          isSelected ? "border-purple" : "border-transparent hover:border-purple-soft"
                        }`}
                      >
                        {p.url && (
                          // Ліниве завантаження — у «Усіх фото» можуть бути сотні кадрів.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.url}
                            alt=""
                            loading="lazy"
                            draggable={false}
                            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                          />
                        )}
                        {tab !== "favorites" && favoriteIds.has(p.id) && (
                          <Heart className="absolute left-1.5 top-1.5 h-4 w-4 fill-purple text-white drop-shadow" />
                        )}
                        {isSelected && (
                          <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-purple text-[11px] font-bold text-white">
                            {/* Кілька фото в місці — показуємо порядок (позицію на сторінці). */}
                            {maxPhotos > 1 ? selected.indexOf(p.id) + 1 : <Check className="h-3 w-3" strokeWidth={3} />}
                          </span>
                        )}
                        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-3 text-left font-mono text-[9px] text-white">
                          {p.filename}
                        </span>
                      </button>
                      {fullscreenEnabled && (
                        <button
                          onClick={() => setOpenId(p.id)}
                          aria-label={`Переглянути ${p.filename} на весь екран`}
                          className="absolute bottom-5 right-1 flex h-9 w-9 items-center justify-center"
                        >
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white">
                            <Maximize2 className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {error && <p className="mt-2 text-xs text-warn">{error}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" variant="ghost" className="w-auto" onClick={onClose} disabled={saving}>
              Скасувати
            </Button>
            <Button size="sm" className="w-auto" onClick={handleSave} disabled={saving}>
              {saving ? "Зберігаємо…" : "Зберегти"}
            </Button>
          </div>
        </div>
      </div>
      {openIndex >= 0 && (
        <PhotoViewer
          photos={viewerPhotos}
          index={openIndex}
          onIndexChange={(i) => setOpenId(viewerPhotos[i]?.id ?? null)}
          onClose={() => setOpenId(null)}
          commentsEnabled={false}
          downloadEnabled={false}
          extraActions={(p) => (
            <>
              {pickButton(p.id)}
              {childPhotosEnabled && tab !== "child" && (
                <span className="relative">
                  <FaceSearchButton
                    key={p.id}
                    photoId={p.id}
                    senior={senior}
                    label={findLabel}
                    imageUrl={p.previewUrl ?? p.thumbnailUrl}
                    // Згоду перевіряє сервер: якщо її ще немає, він відповість needConsent.
                    consent
                    onConsentGiven={() => {}}
                    onResult={(ids) => {
                      onChildIds(ids);
                      setTab("child");
                      setOpenId(null);
                    }}
                  />
                </span>
              )}
            </>
          )}
        />
      )}
      {askConsent && <ConsentModal senior={senior} busy={childBusy} onAgree={agree} onClose={() => setAskConsent(false)} />}
      {options && (
        <FacePickerModal
          title={senior ? "Хто з них ви?" : "Хто з них ваша дитина?"}
          busy={childBusy}
          faces={options.map((o) => ({
            key: `${o.photoId}-${o.faceIndex}`,
            imageUrl: [...(classPhotos ?? []), ...allFavorites].find((p) => p.id === o.photoId)?.url ?? undefined,
            box: o.box,
          }))}
          onPick={(i) => chooseFace(options[i])}
          onClose={() => setOptions(null)}
        />
      )}
    </>
  );
}
