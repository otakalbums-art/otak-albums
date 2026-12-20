"use client";

import { useEffect, useState } from "react";
import { Card, Button } from "@otak/ui";
import { PhotoPicker } from "./photo-picker";
import { Questionnaire } from "./questionnaire";
import { redirectToLogin } from "@/lib/session-redirect";
import { Check, CheckCircle2, Clock, EyeOff, Heart, Lock } from "lucide-react";

type Photo = { id: string; filename: string; category?: string; url: string | null; previewUrl?: string };
type Slot = { id: string; label: string; max_photos: number; sort_order: number; position_labels?: string[]; photo_categories?: string[]; category_labels?: string[] };
type Variant = { id: string; name: string; description: string | null; price: number };
type TextSlot = { id: string; key: string; label: string };

/** «15 грудня о 14:30» */
function formatMoment(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString("uk-UA", { day: "numeric", month: "long" })} о ${d.toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}`;
}

/**
 * "Сформувати альбом" — учень заповнює ті самі CRM-слоти (Портрет 1,
 * Фото 1 студія...), що налаштовані для типу альбому його класу, обираючи
 * фото з усієї галереї класу або зі свого "Обраного" (apps/client/app/gallery). Обмеження "не
 * більше й не менше" тримається самою структурою слотів — просто немає
 * зайвого місця, куди покласти більше фото, ніж треба.
 *
 * Внизу — текстові слоти типу альбому (Цитата тощо), якщо вони є:
 * /api/profile. Окремої сторінки «Мій профіль» більше немає — не змушуємо йти на
 * окрему сторінку одразу після того, як він щойно закінчив підбирати фото
 * тут же. Підтвердження відбору (нижче) стосується лише фото-слотів — як
 * і раніше, текстові поля не блокують і не потрібні для "Підтвердити
 * відбір" (перевіряє лише /api/album-slots/confirm на сервері).
 */
export default function AlbumPage() {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [assignments, setAssignments] = useState<Record<string, Photo[]>>({});
  const [favorites, setFavorites] = useState<Photo[]>([]);
  // Уся галерея класу для вкладки «Усі фото» в пікері — тягнемо при першому відкритті.
  const [allPhotos, setAllPhotos] = useState<Photo[] | null>(null);
  const [confirmedAt, setConfirmedAt] = useState<string | null>(null);
  // Після підтвердження змінювати можна ще 24 год (сервер: selectionLock), далі — в роботу.
  const [lock, setLock] = useState<{ locksAt: string | null; locked: boolean }>({ locksAt: null, locked: false });
  const [askConfirm, setAskConfirm] = useState(false);
  const [blankAnswers, setBlankAnswers] = useState(0);
  // Перемикачі адміна: перегляд фото (приховує й вибрані) і редагування (замикає вибір).
  const [access, setAccess] = useState({ gallery: true, editing: true, fullscreen: true, childPhotos: false, senior: false, findLabel: "" });
  // Знайдені фото дитини — раз на відкриття сторінки, спільні для всіх місць альбому.
  const [childIds, setChildIds] = useState<string[] | null>(null);
  const [pickerSlot, setPickerSlot] = useState<Slot | null>(null);
  // Варіанти альбому (0022): базовий або з доплатою (+4 портрети, додатковий розворот…).
  const [variants, setVariants] = useState<Variant[]>([]);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [basePrice, setBasePrice] = useState<number | null>(null);
  const [baseDescription, setBaseDescription] = useState<string | null>(null);
  const [variantSaving, setVariantSaving] = useState(false);
  const [variantError, setVariantError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmMessage, setConfirmMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const [textSlots, setTextSlots] = useState<TextSlot[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [textStatus, setTextStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [textError, setTextError] = useState<string | null>(null);

  function refetch() {
    return fetch("/api/album-slots")
      .then((r) => {
        if (r.status === 401) {
          redirectToLogin();
          return null;
        }
        return r.json();
      })
      .then((data) => {
        if (!data) return;
        setSlots(data.slots ?? []);
        setAssignments(data.assignments ?? {});
        setFavorites(data.favorites ?? []);
        setConfirmedAt(data.confirmedAt ?? null);
        setLock({ locksAt: data.locksAt ?? null, locked: data.locked === true });
        setAccess({
          gallery: data.galleryEnabled !== false,
          editing: data.editingEnabled !== false,
          fullscreen: data.downloadEnabled !== false,
          childPhotos: data.childPhotosEnabled === true,
          senior: data.senior === true,
          findLabel: data.findLabel ?? "",
        });
        setVariants(data.variants ?? []);
        setVariantId(data.variantId ?? null);
        setBasePrice(data.basePrice ?? null);
        setBaseDescription(data.baseDescription ?? null);
        window.dispatchEvent(new Event("otak:progress")); // помічник (app/assistant.tsx)
      })
      .catch(() => {});
  }

  useEffect(() => {
    refetch();
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setTextSlots(data.slots ?? []);
        setAnswers(data.answers ?? {});
      })
      .catch(() => {});
  }, []);

  async function handleTextSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTextStatus("saving");
    setTextError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) throw new Error("Не вдалося зберегти");
      setTextStatus("saved");
    } catch {
      setTextError("Не вдалося зберегти. Спробуй ще раз.");
      setTextStatus("idle");
    }
  }

  function openPicker(slot: Slot) {
    if (!access.gallery || !access.editing) return;
    setPickerSlot(slot);
    if (allPhotos !== null) return;
    fetch("/api/photos")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setAllPhotos(
          (data.photos ?? []).map((p: { id: string; filename: string; category?: string; thumbnailUrl?: string; previewUrl?: string }) => ({
            id: p.id,
            filename: p.filename,
            category: p.category,
            url: p.thumbnailUrl ?? null,
            previewUrl: p.previewUrl,
          }))
        );
      })
      .catch(() => {});
  }

  async function saveSlot(slotId: string, photoIds: string[]) {
    const res = await fetch(`/api/album-slots/${slotId}`, { method: "PUT", body: JSON.stringify({ photoIds }) });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? "Не вдалося зберегти");
    }
    const data = await res.json().catch(() => ({}));
    setPickerSlot(null);
    setConfirmMessage(
      data.confirmationReset
        ? { type: "error", text: "Не всі місця заповнені, тому підтвердження знято. Оберіть фото й підтвердьте вибір ще раз." }
        : null
    );
    await refetch();
  }

  async function chooseVariant(next: string | null) {
    if (next === variantId || !access.editing) return;
    setVariantSaving(true);
    setVariantError(null);
    const res = await fetch("/api/album-variant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId: next }),
    });
    const data = await res.json().catch(() => ({}));
    setVariantSaving(false);
    if (!res.ok) {
      setVariantError(data.error ?? "Не вдалося змінити варіант");
      return;
    }
    setConfirmMessage(null);
    window.dispatchEvent(new Event("otak:variant-changed"));
    await refetch();
  }

  async function handleConfirm() {
    setConfirming(true);
    setConfirmMessage(null);
    const res = await fetch("/api/album-slots/confirm", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setConfirming(false);
    setAskConfirm(false);
    if (!res.ok) setConfirmMessage({ type: "error", text: data.error ?? "Не вдалося підтвердити." });
    if (res.ok) await refetch();
  }

  // Час вийшов, поки сторінка відкрита, — одразу показуємо, що редагування закрите.
  useEffect(() => {
    if (!lock.locksAt || lock.locked) return;
    const left = new Date(lock.locksAt).getTime() - Date.now();
    if (left <= 0) return;
    const timer = setTimeout(refetch, left + 2000);
    return () => clearTimeout(timer);
  }, [lock.locksAt, lock.locked]);

  if (slots === null) return <p className="text-sm text-ink-soft">Завантажуємо…</p>;

  const textForm = textSlots && textSlots.length > 0 && (
        <Card title={null} menu={false} className="mt-6">
          <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-soft">Анкета</div>
          <h2 className="mb-1.5 text-lg font-bold">Твоя сторінка в альбомі</h2>
          <p className="mb-5 text-[13.5px] text-ink-soft">
            Ці відповіді підуть на твою сторінку в альбомі — заповни те, що хочеш бачити надрукованим.
          </p>
          <form onSubmit={handleTextSubmit}>
            {textSlots.map((slot) => (
              <div key={slot.id} className="mb-3.5">
                <label className="mb-1.5 block text-[11.5px] font-semibold text-ink-soft">{slot.label}</label>
                <textarea
                  value={answers[slot.id] ?? ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [slot.id]: e.target.value }))}
                  rows={2}
                  className="w-full rounded-[9px] border-[1.5px] border-line bg-page px-3.5 py-[11px] text-[13.5px] focus:border-purple focus:bg-white focus:outline-none"
                />
              </div>
            ))}
            {textError && <p className="mb-3 text-[12.5px] text-warn">{textError}</p>}
            <Button type="submit" disabled={textStatus === "saving" || lock.locked} className="w-auto">
              {textStatus === "saving" ? (
                "Зберігаємо…"
              ) : textStatus === "saved" ? (
                <>
                  <Check className="h-4 w-4" /> Збережено
                </>
              ) : (
                "Зберегти"
              )}
            </Button>
          </form>
        </Card>
      );

  if (slots.length === 0) {
    return (
      <div>
        <Card menu={false}>
          <p className="text-sm text-ink-soft">
            Для типу альбому твого класу ще не налаштовано жодного фото-слота — звернися до фотографа.
          </p>
        </Card>
        <Questionnaire />
        {textForm}
      </div>
    );
  }

  const filledCount = slots.filter((s) => (assignments[s.id]?.length ?? 0) >= s.max_photos).length;
  const allFilled = filledCount === slots.length;
  const canPick = access.gallery && access.editing;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Сформувати альбом</h1>
          <p className="text-xs text-ink-soft">
            Обирай фото під кожне місце в альбомі — з усієї галереї або зі свого обраного{" "}
            <Heart className="inline h-3 w-3 -translate-y-px fill-purple text-purple" />. Заповнено {filledCount}/{slots.length}.
          </p>
        </div>
        {confirmedAt && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#E7F7EE] px-3 py-1.5 text-[11.5px] font-bold text-ok">
            <CheckCircle2 className="h-3.5 w-3.5" /> {lock.locked ? "Передано в роботу" : "Підтверджено"}
          </span>
        )}
      </div>

      {variants.length > 0 && (
        <div className="mb-4 rounded-xl border border-line bg-card p-3.5">
          <div className="mb-2 text-[12.5px] font-bold">Варіант альбому</div>
          <div className="grid gap-2 sm:grid-cols-3">
            {[{ id: null as string | null, name: "Базовий", description: baseDescription, price: 0 }, ...variants].map((v) => {
              const active = (variantId ?? null) === v.id;
              return (
                <button
                  key={v.id ?? "base"}
                  onClick={() => chooseVariant(v.id)}
                  disabled={!access.editing || variantSaving}
                  className={`rounded-[10px] border-[1.5px] p-3 text-left transition-colors ${
                    active ? "border-purple bg-purple-pale" : "border-line hover:border-purple-soft"
                  } ${!access.editing ? "cursor-default" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold">{v.name}</span>
                    {active && <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-purple" />}
                  </div>
                  <div className="mt-0.5 text-[12px] font-semibold text-purple-deep">
                    {basePrice ? (
                      <>
                        {basePrice + v.price} ₴
                        {v.id && <span className="ml-1 font-normal text-ink-soft">(+{v.price} ₴)</span>}
                      </>
                    ) : v.id ? (
                      `+${v.price} ₴`
                    ) : (
                      "входить у вартість"
                    )}
                  </div>
                  {v.description && <div className="mt-1 whitespace-pre-line text-[11.5px] text-ink-soft">{v.description}</div>}
                </button>
              );
            })}
          </div>
          {variantError && <p className="mt-2 text-[12px] text-warn">{variantError}</p>}
        </div>
      )}

      {!access.gallery ? (
        <p className="mb-4 flex items-start gap-2 rounded-[10px] bg-line/60 p-3.5 text-xs text-ink-soft">
          <EyeOff className="mt-px h-4 w-4 flex-shrink-0" />
          Перегляд фото зараз закритий фотографом. Твій вибір збережений — він з'явиться, щойно перегляд відкриють.
        </p>
      ) : (
        !access.editing && (
          <p className="mb-4 flex items-start gap-2 rounded-[10px] bg-line/60 p-3.5 text-xs text-ink-soft">
            <Lock className="mt-px h-4 w-4 flex-shrink-0" />
            {lock.locked
              ? "Ваш вибір підтверджено й передано в роботу, тому редагування закрите. Якщо потрібно щось виправити, напишіть фотографу."
              : "Вибір фото для альбому закритий фотографом — зараз його можна лише переглянути."}
          </p>
        )
      )}

      {canPick && favorites.length === 0 && (
        <p className="mb-4 rounded-[10px] bg-purple-pale p-3.5 text-xs text-ink-soft">
          Порада: познач фото, що сподобались, сердечком{" "}
          <Heart className="inline h-3 w-3 -translate-y-px fill-purple text-purple" /> у{" "}
          <a href="/gallery" className="font-semibold text-purple hover:underline">
            галереї
          </a>{" "}
          — тоді їх легко знайти у вкладці «Обране». А можна обирати й одразу з усіх фото.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {slots.map((slot) => {
          const photos = assignments[slot.id] ?? [];
          return (
            <button
              key={slot.id}
              id={`slot-${slot.id}`}
              onClick={() => openPicker(slot)}
              disabled={!canPick}
              className={`flex flex-col items-start gap-2 rounded-xl border border-line bg-card p-3 text-left ${
                canPick ? "hover:border-purple-soft" : "cursor-default"
              }`}
            >
              <span className="text-[12.5px] font-bold">
                {slot.label}
                {slot.max_photos > 1 && (
                  <span className={`ml-1.5 font-semibold ${photos.length >= slot.max_photos ? "text-ok" : "text-ink-soft"}`}>
                    {photos.length}/{slot.max_photos}
                  </span>
                )}
              </span>
              {photos.length === 0 ? (
                <span className="flex aspect-[4/5] w-full items-center justify-center rounded-[9px] border border-dashed border-line text-[11px] text-ink-soft">
                  {canPick ? "+ Обрати" : "—"}
                </span>
              ) : (
                <span
                  className="aspect-[4/5] w-full rounded-[9px] border border-line bg-cover bg-center"
                  style={photos[0].url ? { backgroundImage: `url(${photos[0].url})` } : undefined}
                />
              )}
            </button>
          );
        })}
      </div>

      <div id="confirm-selection" className="mt-5 rounded-xl">
        {confirmedAt && access.editing && lock.locksAt ? (
          <p className="flex items-start gap-2 rounded-[10px] bg-[#E7F7EE] p-3.5 text-[13px] text-ok">
            <Clock className="mt-px h-4 w-4 flex-shrink-0" />
            <span>
              <b>Вибір підтверджено.</b> Змінити фото, анкету чи побажання можна до <b>{formatMoment(lock.locksAt)}</b>. Після
              цього редагування закриється, а фото й дані підуть у роботу.
            </span>
          </p>
        ) : (
          !confirmedAt && (
            <Button onClick={() => setAskConfirm(true)} disabled={!canPick || !allFilled || confirming} className="w-auto">
              Підтвердити вибір
            </Button>
          )
        )}
        {canPick && !allFilled && <p className="mt-1.5 text-[11.5px] text-ink-soft">Заповни всі місця вище, щоб підтвердити.</p>}
        {confirmMessage && (
          <p className={`mt-2 text-[12.5px] font-semibold ${confirmMessage.type === "ok" ? "text-ok" : "text-warn"}`}>
            {confirmMessage.text}
          </p>
        )}
      </div>

      {askConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !confirming && setAskConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-card p-5 shadow-card"
          >
            <h3 className="mb-2 flex items-center gap-1.5 text-[15px] font-bold">
              <Clock className="h-5 w-5 text-purple" /> Підтвердити вибір?
            </h3>
            <div className="space-y-2 text-[13px] text-ink-soft">
              <p>
                Після підтвердження доступ до редагування закриється <b className="text-ink">через 24 години</b>, а фото й дані
                будуть передані в роботу.
              </p>
              <p>Протягом цих 24 годин ще можна змінити фото, анкету та побажання до фото. Потім змінити їх самостійно не вийде.</p>
              {blankAnswers > 0 && (
                <p className="rounded-[10px] bg-purple-pale p-3 font-semibold text-purple-deep">
                  В анкеті є порожні або незбережені відповіді: {blankAnswers}. Не забудьте заповнити й зберегти їх за цей час.
                </p>
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button size="sm" variant="ghost" className="w-auto" onClick={() => setAskConfirm(false)} disabled={confirming}>
                Ще перевірю
              </Button>
              <Button size="sm" className="w-auto" onClick={handleConfirm} disabled={confirming}>
                {confirming ? "Підтверджуємо…" : "Підтвердити вибір"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {pickerSlot && (
        <PhotoPicker
          slotLabel={pickerSlot.label}
          maxPhotos={pickerSlot.max_photos}
          positionLabels={pickerSlot.position_labels}
          categories={pickerSlot.photo_categories}
          categoryLabels={pickerSlot.category_labels}
          favorites={favorites}
          allPhotos={allPhotos}
          fullscreenEnabled={access.fullscreen}
          senior={access.senior}
          findLabel={access.findLabel || (access.senior ? "Знайти мої фото" : "Знайти мою дитину")}
          childPhotosEnabled={access.childPhotos}
          childIds={childIds}
          onChildIds={setChildIds}
          initialPhotoIds={(assignments[pickerSlot.id] ?? []).map((p) => p.id)}
          onSave={(photoIds) => saveSlot(pickerSlot.id, photoIds)}
          onClose={() => setPickerSlot(null)}
        />
      )}

      <Questionnaire onBlankCount={setBlankAnswers} />

      {textForm}
    </div>
  );
}
