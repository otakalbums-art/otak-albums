"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@otak/ui";
import { Camera, FileText } from "lucide-react";

type Slot = {
  id: string;
  label: string;
  kind: "photo" | "text";
  max_photos: number;
  filled_by: "admin" | "student";
  sort_order: number;
  position_labels?: string[];
  photo_categories?: string[];
};
type Category = { key: string; label: string };

const KIND_LABEL: Record<Slot["kind"], string> = { photo: "Фото", text: "Текст" };
const KIND_ICON = { photo: Camera, text: FileText };
const FILLED_BY_LABEL: Record<Slot["filled_by"], string> = { admin: "адмін", student: "учень" };

function KindLabel({ kind }: { kind: Slot["kind"] }) {
  const Icon = KIND_ICON[kind];
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="h-3.5 w-3.5 text-ink-soft" /> {KIND_LABEL[kind]}
    </span>
  );
}

/**
 * Фото-місце: кількість фото в базовому альбомі (0 — лише у варіантах) і
 * підписи позицій («Сторінка 1 (з текстом)», «Сторінка 2»…), які бачать
 * батьки під час вибору й адмін у CRM. Зберігається при виході з поля.
 */
function PhotoSlotDetails({ albumTypeId, slot, categories }: { albumTypeId: string; slot: Slot; categories: Category[] }) {
  const router = useRouter();
  const [count, setCount] = useState(String(slot.max_photos));
  const [labels, setLabels] = useState((slot.position_labels ?? []).join("\n"));
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  async function save(body: Record<string, unknown>) {
    setState("saving");
    const res = await fetch(`/api/album-types/${albumTypeId}/slots/${slot.id}`, { method: "PATCH", body: JSON.stringify(body) });
    setState(res.ok ? "saved" : "error");
    if (res.ok) {
      setTimeout(() => setState("idle"), 1500);
      router.refresh();
    }
  }

  // Лише категорії, що досі існують: видалена не має непомітно лишатись у списку.
  const [chosen, setChosen] = useState<string[]>(
    (slot.photo_categories ?? []).filter((k) => categories.some((c) => c.key === k))
  );
  function setCategories(next: string[]) {
    setChosen(next);
    save({ photoCategories: next });
  }

  const labelList = labels.split("\n").map((l) => l.trim());
  return (
    <div className="flex flex-col gap-1.5 py-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span>У базовому альбомі:</span>
        <input
          type="number"
          min={0}
          max={50}
          value={count}
          onChange={(e) => setCount(e.target.value)}
          onBlur={() => Number(count) !== slot.max_photos && save({ maxPhotos: Number(count) || 0 })}
          className="w-16 rounded-[8px] border border-line px-2 py-1 text-xs text-ink outline-none focus:border-purple"
        />
        <span>фото{Number(count) === 0 ? " (місце лише у варіантах)" : ""}</span>
        <button onClick={() => setOpen((v) => !v)} className="text-[11.5px] font-semibold text-purple hover:underline">
          Підписи позицій{slot.position_labels?.filter(Boolean).length ? ` (${slot.position_labels.filter(Boolean).length})` : ""}
        </button>
        {state === "saving" && <span className="text-[11px]">Зберігаємо…</span>}
        {state === "saved" && <span className="text-[11px] text-ok">Збережено</span>}
        {state === "error" && <span className="text-[11px] text-warn">Не вдалося зберегти</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span title="Якщо в класі ще немає жодного фото з цих категорій, батьки побачать усі фото.">Батьки обирають з:</span>
        {[{ key: "", label: "усіх фото" }, ...categories].map((c) => {
          const active = c.key ? chosen.includes(c.key) : chosen.length === 0;
          return (
            <button
              key={c.key}
              aria-pressed={active}
              disabled={state === "saving"}
              onClick={() =>
                setCategories(!c.key ? [] : active ? chosen.filter((k) => k !== c.key) : [...chosen, c.key])
              }
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                active ? "border-purple bg-purple-pale text-purple-deep" : "border-line text-ink-soft hover:border-purple-soft"
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>
      {open && (
        <div className="rounded-[9px] border border-line bg-page p-2">
          <textarea
            value={labels}
            onChange={(e) => setLabels(e.target.value)}
            onBlur={() => save({ positionLabels: labelList })}
            rows={4}
            placeholder={"Сторінка 1 (з текстовим блоком)\nСторінка 2"}
            className="w-full rounded-[8px] border border-line bg-card px-2 py-1.5 text-xs text-ink outline-none focus:border-purple"
          />
          <p className="mt-1 text-[10.5px]">
            Кожен рядок — підпис позиції по порядку: 1-й рядок для першого фото, 2-й для другого… Порожні рядки — без
            підпису.
          </p>
        </div>
      )}
    </div>
  );
}

export function SlotsEditor({
  albumTypeId,
  initialSlots,
  categories,
}: {
  albumTypeId: string;
  initialSlots: Slot[];
  categories: Category[];
}) {
  const router = useRouter();
  const [busySlotId, setBusySlotId] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<Slot["kind"]>("photo");
  const [maxPhotos, setMaxPhotos] = useState(1);
  const [filledBy, setFilledBy] = useState<Slot["filled_by"]>("admin");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    setError(null);
    setSaving(true);
    const res = await fetch(`/api/album-types/${albumTypeId}/slots`, {
      method: "POST",
      body: JSON.stringify({
        label,
        kind,
        maxPhotos: kind === "photo" ? maxPhotos : undefined,
        filledBy: kind === "text" ? filledBy : undefined,
      }),
    });
    const data = await res.json();
    setSaving(false);

    if (!res.ok) {
      setError(data.error ?? "Не вдалося створити слот");
      return;
    }

    setOpen(false);
    setLabel("");
    setKind("photo");
    setMaxPhotos(1);
    setFilledBy("admin");
    router.refresh();
  }

  async function handleDelete(slotId: string, slotLabel: string) {
    if (!confirm(`Видалити слот "${slotLabel}"? Усі проставлені фото/відповіді учнів для нього теж зникнуть.`)) return;
    setBusySlotId(slotId);
    await fetch(`/api/album-types/${albumTypeId}/slots/${slotId}`, { method: "DELETE" });
    setBusySlotId(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      {initialSlots.length === 0 ? (
        <p className="text-sm text-ink-soft">Слотів ще немає — додай перший нижче.</p>
      ) : (
        <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full min-w-[560px] text-[13px]">
          <thead>
            <tr className="border-b-[1.5px] border-line text-left text-[11px] font-bold text-ink-soft">
              <th className="py-2">Підпис</th>
              <th>Тип</th>
              <th>Деталі</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {initialSlots.map((s) => (
              <tr key={s.id} className="border-b border-line">
                <td className="py-2.5 font-semibold">{s.label}</td>
                <td>
                  <KindLabel kind={s.kind} />
                </td>
                <td className="text-ink-soft">
                  {s.kind === "photo" ? (
                    <PhotoSlotDetails albumTypeId={albumTypeId} slot={s} categories={categories} />
                  ) : (
                    `заповнює: ${FILLED_BY_LABEL[s.filled_by]}`
                  )}
                </td>
                <td>
                  <button
                    onClick={() => handleDelete(s.id, s.label)}
                    disabled={busySlotId === s.id}
                    className="text-[12px] font-semibold text-warn hover:underline disabled:opacity-50"
                  >
                    Видалити
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      {!open ? (
        <div className="flex justify-end">
          <Button size="sm" className="w-auto" onClick={() => setOpen(true)}>
            + Додати слот
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 rounded-[11px] border border-line p-3.5">
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-ink-soft">Підпис</label>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Портрет 1"
                className="w-full rounded-[9px] border border-line px-2.5 py-1.5 text-xs outline-none focus:border-purple"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-ink-soft">Тип</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as Slot["kind"])}
                className="w-full rounded-[9px] border border-line px-2.5 py-1.5 text-xs outline-none focus:border-purple"
              >
                <option value="photo">Фото</option>
                <option value="text">Текст</option>
              </select>
            </div>
            {kind === "photo" ? (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-ink-soft">Фото в базовому альбомі</label>
                <input
                  type="number"
                  min={0}
                  value={maxPhotos}
                  onChange={(e) => setMaxPhotos(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-[9px] border border-line px-2.5 py-1.5 text-xs outline-none focus:border-purple"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-ink-soft">Хто заповнює</label>
                <select
                  value={filledBy}
                  onChange={(e) => setFilledBy(e.target.value as Slot["filled_by"])}
                  className="w-full rounded-[9px] border border-line px-2.5 py-1.5 text-xs outline-none focus:border-purple"
                >
                  <option value="admin">Адмін (в CRM-таблиці)</option>
                  <option value="student">Учень (сам, на клієнтському сайті)</option>
                </select>
              </div>
            )}
          </div>

          {error && <p className="text-xs font-semibold text-warn">{error}</p>}

          <div className="flex gap-2">
            <Button size="sm" className="w-auto" onClick={handleCreate} disabled={!label.trim() || saving}>
              {saving ? "Додаємо…" : "Додати"}
            </Button>
            <Button size="sm" variant="ghost" className="w-auto" onClick={() => setOpen(false)}>
              Скасувати
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
