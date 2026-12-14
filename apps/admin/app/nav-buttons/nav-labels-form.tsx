"use client";

import { useState } from "react";
import { Button } from "@otak/ui";
import { ScanFace } from "lucide-react";
import { NAV_BUTTONS, NAV_LABEL_MAX, type NavAudience, type NavButtonKey, type NavLabels } from "@otak/supabase/nav-labels";

const AUDIENCES: { key: NavAudience; label: string }[] = [
  { key: "junior", label: "Садочки й 4-ті класи" },
  { key: "senior", label: "Старші класи (9–11)" },
];

export function NavLabelsForm({ initial }: { initial: NavLabels }) {
  const [labels, setLabels] = useState(initial);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  function change(button: NavButtonKey, audience: NavAudience, value: string) {
    setLabels((prev) => ({ ...prev, [button]: { ...prev[button], [audience]: value } }));
    setState("idle");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("saving");
    setError(null);
    try {
      const res = await fetch("/api/nav-labels", { method: "PUT", body: JSON.stringify({ labels }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      setLabels(data.labels);
      setState("saved");
    } catch (err) {
      setError((err instanceof Error && err.message) || "Не вдалося зберегти. Спробуйте ще раз.");
      setState("idle");
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {NAV_BUTTONS.map((b) => (
        <div key={b.key} className="rounded-xl border border-line p-3.5">
          <div className="text-[13.5px] font-bold">{b.title}</div>
          <p className="mb-3 mt-0.5 text-[11.5px] text-ink-soft">{b.where}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {AUDIENCES.map((a) => {
              const value = labels[b.key][a.key];
              return (
                <label key={a.key} className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">{a.label}</span>
                  <input
                    value={value}
                    maxLength={NAV_LABEL_MAX}
                    disabled={state === "saving"}
                    placeholder={b.defaults[a.key]}
                    onChange={(e) => change(b.key, a.key, e.target.value)}
                    className="w-full rounded-[9px] border border-line px-3 py-2 text-[14px] outline-none focus:border-purple"
                  />
                  {/* Так кнопка виглядає під фото на весь екран */}
                  <span className="mt-2 flex items-center justify-center gap-1.5 rounded-[9px] bg-ink px-3 py-2.5 text-sm font-bold text-white/80">
                    <ScanFace className="h-4 w-4 flex-shrink-0" /> {value.trim() || b.defaults[a.key]}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      ))}
      <p className="text-[11.5px] text-ink-soft">
        До {NAV_LABEL_MAX} символів. Порожнє поле — стандартна назва. Батьки побачать нову назву після оновлення сторінки.
      </p>
      {error && <p className="text-xs font-semibold text-warn">{error}</p>}
      <div>
        <Button type="submit" size="sm" className="w-auto" disabled={state === "saving"}>
          {state === "saving" ? "Зберігаємо…" : state === "saved" ? "Збережено" : "Зберегти"}
        </Button>
      </div>
    </form>
  );
}
