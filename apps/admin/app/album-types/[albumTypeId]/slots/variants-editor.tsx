"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Toggle } from "@otak/ui";
import { ImagePlus, Plus, Trash2 } from "lucide-react";

type Slot = { id: string; label: string; kind: string; max_photos: number };
type Variant = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  promote: boolean;
  enabled: boolean;
  image_path: string | null;
  imageUrl: string | null;
};
type Row = { variant_id: string; slot_id: string; photo_count: number };

const input = "rounded-[8px] border border-line px-2 py-1.5 text-[13px] outline-none focus:border-purple";

function VariantCard({ variant, photoSlots, rows }: { variant: Variant; photoSlots: Slot[]; rows: Row[] }) {
  const router = useRouter();
  const [name, setName] = useState(variant.name);
  const [price, setPrice] = useState(String(variant.price));
  const [description, setDescription] = useState(variant.description ?? "");
  const [counts, setCounts] = useState<Record<string, string>>(
    Object.fromEntries(photoSlots.map((s) => [s.id, String(rows.find((r) => r.slot_id === s.id)?.photo_count ?? "")]))
  );
  const [state, setState] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function patch(body: Record<string, unknown>) {
    setState("Зберігаємо…");
    const res = await fetch(`/api/album-variants/${variant.id}`, { method: "PATCH", body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setState(res.ok ? "Збережено" : data.error ?? "Не вдалося зберегти");
    if (res.ok) {
      setTimeout(() => setState(null), 1500);
      router.refresh();
    }
  }

  async function uploadImage(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`/api/album-variants/${variant.id}/image`, { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setState(data.error ?? "Не вдалося завантажити зображення");
    router.refresh();
  }

  async function remove() {
    if (
      !confirm(
        `Видалити варіант «${variant.name}»? У дітей, які його обрали, стане базовий альбом, а доплату буде знято із суми замовлення.\n\nЯкщо треба лише прибрати його від батьків — краще вимкніть перемикач «Увімкнено».`
      )
    )
      return;
    await fetch(`/api/album-variants/${variant.id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className={`rounded-xl border border-line p-3.5 ${variant.enabled ? "" : "bg-page opacity-75"}`}>
      <div className="mb-2.5 flex flex-wrap items-end gap-2.5">
        <label className="min-w-[200px] flex-1 text-[11px] font-semibold text-ink-soft">
          Назва
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() !== variant.name && patch({ name })}
            className={`${input} mt-1 block w-full font-semibold text-ink`}
          />
        </label>
        <label className="w-[130px] text-[11px] font-semibold text-ink-soft">
          Доплата, ₴
          <input
            type="number"
            min={0}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            onBlur={() => Number(price) !== variant.price && patch({ price: Number(price) || 0 })}
            className={`${input} mt-1 block w-full text-ink`}
          />
        </label>
        <button onClick={remove} className="mb-1 inline-flex items-center gap-1 text-[12px] font-semibold text-warn hover:underline">
          <Trash2 className="h-3.5 w-3.5" /> Видалити
        </button>
      </div>

      <label className="mb-2.5 block text-[11px] font-semibold text-ink-soft">
        Опис для батьків (у спливному вікні)
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => description.trim() !== (variant.description ?? "") && patch({ description })}
          rows={2}
          maxLength={300}
          placeholder="Напр.: додатковий розворот — 4 портрети на одній сторінці й 6 фото в кубі на другій"
          className={`${input} mt-1 block w-full font-normal text-ink`}
        />
      </label>

      <div className="mb-2.5">
        <div className="mb-1 text-[11px] font-semibold text-ink-soft">Скільки фото в кожному місці для цього варіанту</div>
        <div className="flex flex-wrap gap-2">
          {photoSlots.map((s) => (
            <label key={s.id} className="flex items-center gap-1.5 rounded-[9px] bg-page px-2.5 py-1.5 text-[12.5px]">
              {s.label}
              <input
                type="number"
                min={0}
                max={50}
                value={counts[s.id] ?? ""}
                placeholder={String(s.max_photos)}
                onChange={(e) => setCounts((c) => ({ ...c, [s.id]: e.target.value }))}
                onBlur={() =>
                  patch({ counts: { [s.id]: counts[s.id] === "" ? null : Number(counts[s.id]) } })
                }
                className={`${input} w-14 py-1`}
              />
            </label>
          ))}
        </div>
        <p className="mt-1 text-[10.5px] text-ink-soft">
          Порожнє поле — як у базовому альбомі (сіре число). 0 — місця в цьому варіанті немає.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-2 text-[12.5px]">
          <Toggle checked={variant.enabled} onChange={(v) => patch({ enabled: v })} aria-label="Увімкнено" />
          {variant.enabled ? "Увімкнено" : <span className="font-semibold text-warn">Вимкнено — батьки не бачать</span>}
        </span>
        <span className="inline-flex items-center gap-2 text-[12.5px]">
          <Toggle checked={variant.promote} onChange={(v) => patch({ promote: v })} aria-label="Пропонувати батькам" />
          Пропонувати батькам (спливне вікно й панель у кабінеті)
        </span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[9px] border-[1.5px] border-line px-2.5 py-1.5 text-[12px] font-bold hover:border-purple-soft">
          <ImagePlus className="h-3.5 w-3.5" /> {busy ? "Завантажуємо…" : variant.imageUrl ? "Замінити приклад" : "Приклад розвороту (фото)"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadImage(e.target.files?.[0])} />
        </label>
        {state && <span className="text-[11.5px] text-ink-soft">{state}</span>}
      </div>
      {variant.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={variant.imageUrl} alt="" className="mt-2.5 max-h-48 rounded-[9px] border border-line" />
      )}
    </div>
  );
}

/**
 * Варіанти альбому (розширення з доплатою), 0022_album_variants.sql: назва,
 * доплата, кількість фото в місцях, чи пропонувати батькам у кабінеті, приклад-фото.
 */
export function VariantsEditor({
  albumTypeId,
  slots,
  variants,
  rows,
  basePrice,
  baseDescription,
}: {
  albumTypeId: string;
  slots: Slot[];
  variants: Variant[];
  rows: Row[];
  basePrice: number | null;
  baseDescription: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [baseDesc, setBaseDesc] = useState(baseDescription ?? "");
  const [baseState, setBaseState] = useState<string | null>(null);

  async function saveBaseDesc() {
    if (baseDesc.trim() === (baseDescription ?? "")) return;
    setBaseState("Зберігаємо…");
    const res = await fetch(`/api/album-types/${albumTypeId}`, { method: "PATCH", body: JSON.stringify({ baseDescription: baseDesc }) });
    setBaseState(res.ok ? "Збережено" : "Не вдалося зберегти");
    if (res.ok) {
      setTimeout(() => setBaseState(null), 1500);
      router.refresh();
    }
  }
  const [error, setError] = useState<string | null>(null);
  const photoSlots = slots.filter((s) => s.kind === "photo");

  async function create() {
    setError(null);
    const res = await fetch(`/api/album-types/${albumTypeId}/variants`, { method: "POST", body: JSON.stringify({ name }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "Не вдалося створити");
    setName("");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-soft">
        Розширення альбому з доплатою (напр. «+4 портрети на сторінці», «Додатковий розворот»). Доплата додається до ціни
        альбому{basePrice ? ` (${basePrice} ₴)` : ""}. Варіант обирають батьки в кабінеті або адмін у CRM — від нього
        залежить, скільки фото треба обрати в кожне місце.
      </p>
      <div className="rounded-xl border border-line p-3.5">
        <div className="mb-1 text-[13px] font-bold">
          Базовий{basePrice ? ` — ${basePrice} ₴` : ""}
        </div>
        <label className="text-[11px] font-semibold text-ink-soft">
          Короткий опис для батьків {baseState && <span className="ml-2 font-normal">{baseState}</span>}
          <textarea
            value={baseDesc}
            onChange={(e) => setBaseDesc(e.target.value)}
            onBlur={saveBaseDesc}
            rows={2}
            maxLength={300}
            placeholder="Напр. «Обираєте один портрет на першу сторінку, один на другу сторінку та одне фото в кубі»"
            className={`${input} mt-1 block w-full font-normal text-ink`}
          />
        </label>
      </div>
      {photoSlots.length === 0 && (
        <p className="text-xs font-semibold text-warn">Спершу додайте фото-місця вище — варіанти змінюють їхню кількість фото.</p>
      )}
      {variants.map((v) => (
        <VariantCard key={v.id} variant={v} photoSlots={photoSlots} rows={rows.filter((r) => r.variant_id === v.id)} />
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Назва нового варіанту, напр. «Додатковий розворот»"
          className={`${input} min-w-[260px] flex-1`}
        />
        <button
          onClick={create}
          disabled={!name.trim()}
          className="inline-flex items-center gap-1 rounded-[9px] bg-purple px-3.5 py-2 text-[13px] font-bold text-white disabled:opacity-40"
        >
          <Plus className="h-4 w-4" /> Додати варіант
        </button>
      </div>
      {error && <p className="text-xs font-semibold text-warn">{error}</p>}
    </div>
  );
}
