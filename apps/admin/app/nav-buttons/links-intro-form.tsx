"use client";

import { useMemo, useState } from "react";
import { Button } from "@otak/ui";
import { DEFAULT_LINKS_INTRO, renderLinksIntro } from "@otak/supabase/cabinet";

type AlbumType = { id: string; name: string; links_intro: string | null };

/** Вступ «Повідомлення з посиланнями» в CRM — для кожного типу альбому або одразу для кількох. */
export function LinksIntroForm({ types: initial }: { types: AlbumType[] }) {
  const [types, setTypes] = useState(initial);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [text, setText] = useState(DEFAULT_LINKS_INTRO);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  const allSelected = types.length > 0 && selected.size === types.length;
  const preview = useMemo(() => renderLinksIntro(text, "4-А", "12 грудня"), [text]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      // Один вибраний тип — підставляємо його поточний текст, щоб було зручно правити
      if (next.size === 1) {
        const t = types.find((x) => x.id === [...next][0]);
        setText(t?.links_intro || DEFAULT_LINKS_INTRO);
      }
      return next;
    });
    setState("idle");
  }

  async function save() {
    setState("saving");
    setError(null);
    try {
      const ids = [...selected];
      const res = await fetch("/api/album-types/links-intro", {
        method: "PUT",
        body: JSON.stringify({ albumTypeIds: ids, text: text.trim() === DEFAULT_LINKS_INTRO ? "" : text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      setTypes((prev) => prev.map((t) => (selected.has(t.id) ? { ...t, links_intro: data.text } : t)));
      setState("saved");
    } catch (err) {
      setError((err instanceof Error && err.message) || "Не вдалося зберегти. Спробуйте ще раз.");
      setState("idle");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-line p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[13.5px] font-bold">1. Оберіть типи альбомів</span>
          <button
            type="button"
            className="text-[12px] font-semibold text-purple hover:underline"
            onClick={() => {
              setSelected(allSelected ? new Set() : new Set(types.map((t) => t.id)));
              setState("idle");
            }}
          >
            {allSelected ? "Зняти всі" : "Вибрати всі"}
          </button>
        </div>
        {types.length === 0 ? (
          <p className="text-xs text-ink-soft">Типів альбомів ще немає.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {types.map((t) => (
              <label
                key={t.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-[9px] border px-3 py-2 ${
                  selected.has(t.id) ? "border-purple bg-purple-pale" : "border-line"
                }`}
              >
                <input type="checkbox" className="mt-0.5" checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold">{t.name}</span>
                  <span className="block truncate text-[11.5px] text-ink-soft">
                    {t.links_intro ? t.links_intro.split("\n")[0] : "Стандартний текст"}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-line p-3.5">
        <div className="mb-1 text-[13.5px] font-bold">2. Текст</div>
        <p className="mb-2 text-[11.5px] text-ink-soft">
          <b>{"{клас}"}</b> — назва класу чи групи, <b>{"{дата}"}</b> — дата фотосесії (рядок із датою зникає, якщо дати немає).
          Фотограф і далі може поправити текст прямо в CRM перед копіюванням.
        </p>
        <textarea
          value={text}
          rows={4}
          maxLength={2000}
          onChange={(e) => {
            setText(e.target.value);
            setState("idle");
          }}
          className="w-full rounded-[9px] border border-line px-3 py-2 text-[14px] outline-none focus:border-purple"
        />
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            className="text-[12px] font-semibold text-ink-soft hover:underline"
            onClick={() => {
              setText(DEFAULT_LINKS_INTRO);
              setState("idle");
            }}
          >
            Повернути стандартний
          </button>
        </div>
        <div className="mt-3 text-[11.5px] font-semibold text-ink-soft">Так виглядатиме (приклад для «4-А»):</div>
        <pre className="mt-1 whitespace-pre-wrap rounded-[9px] bg-page px-3 py-2 font-sans text-[13px]">{preview}</pre>
      </div>

      {error && <p className="text-xs font-semibold text-warn">{error}</p>}
      <div>
        <Button size="sm" className="w-auto" disabled={state === "saving" || selected.size === 0} onClick={save}>
          {state === "saving"
            ? "Зберігаємо…"
            : state === "saved"
              ? "Збережено"
              : selected.size
                ? `Зберегти для вибраних (${selected.size})`
                : "Оберіть типи альбомів"}
        </Button>
      </div>
    </div>
  );
}
