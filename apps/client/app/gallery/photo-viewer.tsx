"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Download, Heart, Loader2, MessageSquare, X } from "lucide-react";

export type ViewerPhoto = {
  id: string;
  filename: string;
  thumbnailUrl?: string;
  previewUrl?: string;
  is_favorite: boolean;
  comment?: string | null;
};

const COMMENT_MAX = 100;

/**
 * Перегляд фото на весь екран:
 *  - гортання вперед/назад — стрілки на екрані, свайп пальцем, ← → на клавіатурі;
 *    порядок — той самий список, що в сітці (з урахуванням фільтрів), з будь-якого фото;
 *  - назва файлу внизу (і на телефоні);
 *  - коментар батьків до фото (до 100 символів) — бачить адмін у CRM;
 *  - сусідні фото підвантажуються наперед, щоб гортання було миттєвим.
 */
export function PhotoViewer({
  photos,
  index,
  onIndexChange,
  onClose,
  onToggleFavorite,
  onSaveComment,
  commentsEnabled,
  downloadEnabled,
  extraActions,
}: {
  photos: ViewerPhoto[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** Немає — без сердечка (вибір фото для альбому). */
  onToggleFavorite?: (id: string) => void;
  onSaveComment?: (id: string, comment: string) => Promise<string | null>; // текст помилки або null
  commentsEnabled: boolean;
  downloadEnabled: boolean;
  extraActions?: (photo: ViewerPhoto) => ReactNode;
}) {
  const photo = photos[index];
  const hasPrev = index > 0;
  const hasNext = index < photos.length - 1;
  const go = (delta: number) => {
    const next = index + delta;
    if (next >= 0 && next < photos.length) onIndexChange(next);
  };

  // Клавіатура: ← → гортати, Esc — закрити (але не коли друкуємо коментар).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing = (e.target as HTMLElement)?.tagName === "INPUT";
      if (e.key === "Escape") onClose();
      else if (!typing && e.key === "ArrowLeft") go(-1);
      else if (!typing && e.key === "ArrowRight") go(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Сусідні фото — наперед у кеш браузера.
  useEffect(() => {
    for (const p of [photos[index - 1], photos[index + 1], photos[index + 2]]) {
      const src = p?.previewUrl ?? p?.thumbnailUrl;
      if (src) new Image().src = src;
    }
  }, [index, photos]);

  // Свайп: горизонтальний рух > 50 px і більший за вертикальний.
  const touch = useRef<{ x: number; y: number } | null>(null);

  // Коментар
  const [draft, setDraft] = useState(photo?.comment ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDraft(photo?.comment ?? "");
    setSaved(false);
    setError(null);
  }, [photo?.id, photo?.comment]);
  const dirty = draft.trim() !== (photo?.comment ?? "");

  async function save() {
    if (!photo || !onSaveComment) return;
    setSaving(true);
    setError(null);
    const err = await onSaveComment(photo.id, draft.trim());
    setSaving(false);
    if (err) setError(err);
    else {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  }

  if (!photo) return null;
  const navBtn =
    "absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm hover:bg-white/25 disabled:opacity-0";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/95" onClick={onClose}>
      {/* Верх: лічильник і закрити */}
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))] text-white" onClick={(e) => e.stopPropagation()}>
        <span className="rounded-full bg-white/10 px-3 py-1 text-[12.5px] font-semibold">
          {index + 1} / {photos.length}
        </span>
        <button
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          aria-label="Закрити"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Фото + стрілки */}
      <div
        className="relative min-h-0 flex-1"
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
        }}
      >
        {/* Не <img> навмисно: тут лише стиснений preview, а зберігати треба оригінал (кнопка «Завантажити»). */}
        <div
          role="img"
          aria-label={photo.filename}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          className="absolute inset-x-2 inset-y-0 select-none bg-contain bg-center bg-no-repeat [-webkit-touch-callout:none] sm:inset-x-16"
          style={{ backgroundImage: `url(${photo.previewUrl ?? photo.thumbnailUrl})` }}
        />
        <button
          onClick={(e) => {
            e.stopPropagation();
            go(-1);
          }}
          disabled={!hasPrev}
          className={`${navBtn} left-2 sm:left-4`}
          aria-label="Попереднє фото"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            go(1);
          }}
          disabled={!hasNext}
          className={`${navBtn} right-2 sm:right-4`}
          aria-label="Наступне фото"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      </div>

      {/* Низ: назва файлу, дії, коментар */}
      <div
        className="mx-auto w-full max-w-[640px] px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 text-center font-mono text-[13px] font-semibold text-white">{photo.filename}</div>
        <div className="mb-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          {onToggleFavorite && (
            <button
              onClick={() => onToggleFavorite(photo.id)}
              className={`inline-flex items-center gap-1.5 text-sm font-bold ${photo.is_favorite ? "text-white" : "text-white/60"}`}
            >
              <Heart className={`h-4 w-4 ${photo.is_favorite ? "fill-white" : ""}`} />
              {photo.is_favorite ? "В обраному" : "В обране"}
            </button>
          )}
          {extraActions?.(photo)}
          {downloadEnabled && (
            <a
              href={`/api/photos/${photo.id}/download`}
              download
              className="inline-flex items-center gap-1.5 text-sm font-bold text-white/80 hover:text-white"
            >
              <Download className="h-4 w-4" />
              Завантажити
            </a>
          )}
        </div>

        {commentsEnabled ? (
          <div className="flex items-center gap-2 rounded-2xl bg-white/10 p-1.5 pl-3">
            <MessageSquare className="h-4 w-4 flex-shrink-0 text-white/60" />
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, COMMENT_MAX))}
              onKeyDown={(e) => e.key === "Enter" && dirty && save()}
              maxLength={COMMENT_MAX}
              placeholder="Побажання до цього фото, напр. «Прибрати почервоніння»"
              className="min-w-0 flex-1 bg-transparent py-1.5 text-[14px] text-white placeholder:text-white/40 focus:outline-none"
            />
            <span className="text-[10.5px] tabular-nums text-white/40">
              {draft.length}/{COMMENT_MAX}
            </span>
            <button
              onClick={save}
              disabled={!dirty || saving}
              className="inline-flex h-8 items-center gap-1 rounded-xl bg-purple px-3 text-[12.5px] font-bold text-white disabled:bg-white/10 disabled:text-white/50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : saved ? <Check className="h-3.5 w-3.5" /> : null}
              {saved ? "Збережено" : "Зберегти"}
            </button>
          </div>
        ) : (
          photo.comment && (
            <div className="flex items-center gap-2 rounded-2xl bg-white/10 px-3 py-2 text-[13.5px] text-white/80">
              <MessageSquare className="h-4 w-4 flex-shrink-0 text-white/60" />
              {photo.comment}
            </div>
          )
        )}
        {error && <div className="mt-1.5 text-center text-[12px] font-semibold text-[#FF9C9C]">{error}</div>}
      </div>
    </div>
  );
}
