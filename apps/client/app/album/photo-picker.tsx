"use client";

import { useMemo, useState } from "react";
import { Button } from "@otak/ui";
import { Check, Heart, Maximize2 } from "lucide-react";
import { PhotoViewer } from "../gallery/photo-viewer";

type Photo = { id: string; filename: string; url: string | null; previewUrl?: string };
type Tab = "favorites" | "all";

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
  favorites,
  allPhotos,
  fullscreenEnabled,
  initialPhotoIds,
  onSave,
  onClose,
}: {
  slotLabel: string;
  maxPhotos: number;
  /** Що означає кожна позиція по черзі вибору («1 сторінка з текстом» …). */
  positionLabels?: string[];
  favorites: Photo[];
  allPhotos: Photo[] | null;
  /** Чи можна відкрити фото на весь екран (адмін міг вимкнути разом із завантаженням). */
  fullscreenEnabled: boolean;
  initialPhotoIds: string[];
  onSave: (photoIds: string[]) => Promise<void>;
  onClose: () => void;
}) {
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
  const list = tab === "favorites" ? favorites : allPhotos;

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

          <div className="mb-3 flex gap-[3px] self-start rounded-[9px] border border-line bg-page p-[3px]">
            <button
              onClick={() => setTab("favorites")}
              className={`inline-flex items-center gap-1 rounded-[6px] px-3.5 py-[7px] text-xs font-semibold ${
                tab === "favorites" ? "bg-purple-pale text-purple-deep" : "text-ink-soft"
              }`}
            >
              <Heart className="h-3.5 w-3.5" /> Обране ({favorites.length})
            </button>
            <button
              onClick={() => setTab("all")}
              className={`rounded-[6px] px-3.5 py-[7px] text-xs font-semibold ${
                tab === "all" ? "bg-purple-pale text-purple-deep" : "text-ink-soft"
              }`}
            >
              Усі фото{allPhotos ? ` (${allPhotos.length})` : ""}
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {list === null ? (
              <p className="text-sm text-ink-soft">Завантажуємо фото…</p>
            ) : list.length === 0 ? (
              <p className="text-sm text-ink-soft">
                {tab === "favorites" ? (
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
                        {tab === "all" && favoriteIds.has(p.id) && (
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
          extraActions={(p) => pickButton(p.id)}
        />
      )}
    </>
  );
}
