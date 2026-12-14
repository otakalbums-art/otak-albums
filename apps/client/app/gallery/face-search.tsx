"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Loader2, ScanFace, X } from "lucide-react";

type Face = { face_index: number; box: number[] };

/**
 * Модалки — у document.body: кнопка живе в нижній панелі перегляду фото, а та
 * зсунута transform-ом, і position:fixed усередині неї рахувався б від панелі,
 * а не від екрана (вікно «провалювалось» униз і обрізалось на телефоні).
 */
function Portal({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}

/**
 * «Знайти мою дитину» у перегляді фото: бере обличчя з фото (якщо їх кілька —
 * батьки вибирають своє), за потреби питає згоду на обробку обличчя й шукає
 * всі фото цієї дитини (/api/faces/search). Результат — список id фото.
 */
export function FaceSearchButton({
  photoId,
  imageUrl,
  senior,
  label,
  consent,
  onConsentGiven,
  onResult,
}: {
  photoId: string;
  imageUrl?: string;
  /** 9–11 клас: звертаємось до самого учня, а не до батьків. */
  senior: boolean;
  /** Назва кнопки — з адмінки («Кнопки навігації»). */
  label: string;
  consent: boolean;
  onConsentGiven: () => void;
  onResult: (ids: string[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [picker, setPicker] = useState<Face[] | null>(null);
  const [askConsentFor, setAskConsentFor] = useState<number | null>(null);

  async function search(faceIndex: number) {
    if (!consent) {
      setAskConsentFor(faceIndex);
      return;
    }
    setBusy(true);
    setNote(null);
    const res = await fetch("/api/faces/search", { method: "POST", body: JSON.stringify({ photoId, faceIndex }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data.needConsent) return setAskConsentFor(faceIndex);
    if (!res.ok) return setNote(data.error ?? "Не вдалося виконати пошук");
    setPicker(null);
    onResult(data.ids ?? []);
  }

  async function start() {
    setBusy(true);
    setNote(null);
    const res = await fetch(`/api/faces/${photoId}`);
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setNote(data.error ?? "Не вдалося отримати обличчя");
    if (!data.analyzed) return setNote("Це фото ще обробляється — спробуйте за кілька хвилин.");
    const faces: Face[] = data.faces ?? [];
    if (!faces.length)
      return setNote(
        `На цьому фото не знайдено облич — відкрийте фото, де ${senior ? "ваше обличчя" : "обличчя дитини"} добре видно.`
      );
    if (faces.length === 1) return search(faces[0].face_index);
    setPicker(faces);
  }

  async function agree() {
    const faceIndex = askConsentFor;
    setBusy(true);
    const res = await fetch("/api/faces/consent", { method: "POST" });
    setBusy(false);
    if (!res.ok) return setNote("Не вдалося зберегти згоду — спробуйте ще раз.");
    setAskConsentFor(null);
    onConsentGiven();
    if (faceIndex !== null) {
      // consent у пропсах оновиться лише після рендеру — шукаємо одразу.
      setBusy(true);
      const r = await fetch("/api/faces/search", { method: "POST", body: JSON.stringify({ photoId, faceIndex }) });
      const data = await r.json().catch(() => ({}));
      setBusy(false);
      if (!r.ok) return setNote(data.error ?? "Не вдалося виконати пошук");
      setPicker(null);
      onResult(data.ids ?? []);
    }
  }

  return (
    <>
      <button
        onClick={start}
        disabled={busy}
        className="inline-flex items-center gap-1.5 text-sm font-bold text-white/80 hover:text-white disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanFace className="h-4 w-4" />}
        {label || (senior ? "Знайти мої фото" : "Знайти мою дитину")}
      </button>

      {note && (
        <div className="absolute bottom-full left-1/2 mb-2 w-max max-w-[86vw] -translate-x-1/2 whitespace-normal rounded-lg bg-white px-3 py-2 text-center text-xs font-semibold text-ink shadow-lg">
          {note}
        </div>
      )}

      {picker && (
        <FacePickerModal
          faces={picker.map((f) => ({ key: String(f.face_index), imageUrl, box: f.box }))}
          title={senior ? "Хто ви на цьому фото?" : "Хто ваша дитина на цьому фото?"}
          busy={busy}
          onPick={(i) => search(picker[i].face_index)}
          onClose={() => setPicker(null)}
        />
      )}

      {askConsentFor !== null && <ConsentModal senior={senior} busy={busy} onAgree={agree} onClose={() => setAskConsentFor(null)} />}
    </>
  );
}

/** Вибір обличчя: кола з обличчями з одного чи кількох фото. */
export function FacePickerModal({
  faces,
  title,
  busy,
  onPick,
  onClose,
}: {
  faces: { key: string; imageUrl?: string; box: number[] }[];
  title: string;
  busy: boolean;
  onPick: (index: number) => void;
  onClose: () => void;
}) {
  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={() => onClose()}>
        <div
          onClick={(e) => e.stopPropagation()}
          className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-card p-4 shadow-card"
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold">{title}</h3>
            <button onClick={() => onClose()} aria-label="Закрити" className="text-ink-soft">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {faces.map((f, i) => (
              <button
                key={f.key}
                onClick={() => onPick(i)}
                disabled={busy}
                className="h-24 w-24 overflow-hidden rounded-full border-[3px] border-line bg-page bg-no-repeat transition-colors hover:border-purple"
                style={faceCropStyle(f.imageUrl, f.box)}
                aria-label={`Обличчя ${i + 1}`}
              />
            ))}
          </div>
        </div>
      </div>
    </Portal>
  );
}

/** Згода батьків (у 9–11 класах — учня) на обробку обличчя (зберігає /api/faces/consent). */
export function ConsentModal({
  senior,
  busy,
  onAgree,
  onClose,
}: {
  senior: boolean;
  busy: boolean;
  onAgree: () => void;
  onClose: () => void;
}) {
  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
        <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto whitespace-normal rounded-2xl bg-card p-5 shadow-card">
          <h3 className="mb-2 flex items-center gap-1.5 text-[15px] font-bold">
            <ScanFace className="h-5 w-5 text-purple" /> {senior ? "Пошук ваших фото за обличчям" : "Пошук дитини за обличчям"}
          </h3>
          <div className="space-y-2 text-[13px] text-ink-soft">
            <p>
              {senior
                ? "Щоб показати всі ваші фото, система порівнює ваше обличчя з обличчями на інших фото цієї зйомки."
                : "Щоб показати всі фото вашої дитини, система порівнює її обличчя з обличчями на інших фото цієї зйомки."}
            </p>
            <ul className="ml-4 list-disc space-y-1">
              <li>Обробка відбувається на серверах Otak Albums і нікому не передається.</li>
              <li>Використовується лише для пошуку фото в межах вашого класу чи групи.</li>
              <li>Згоду можна відкликати будь-коли внизу сторінки галереї.</li>
              <li>Пошук може помилятися — інколи покаже зайве фото або пропустить потрібне.</li>
            </ul>
          </div>
          <label className="mt-4 flex items-start gap-2 rounded-[10px] bg-purple-pale p-3 text-[13px] font-semibold text-purple-deep">
            <ScanFace className="mt-px h-4 w-4 flex-shrink-0" />
            {senior
              ? "Дозволяю обробку мого обличчя для пошуку моїх фото"
              : "Дозволяю обробку обличчя моєї дитини для пошуку її фото"}
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <button
              onClick={() => onClose()}
              disabled={busy}
              className="rounded-[9px] px-3 py-2 text-[13px] font-semibold text-ink-soft"
            >
              Скасувати
            </button>
            <button
              onClick={onAgree}
              disabled={busy}
              className="rounded-[9px] bg-purple px-4 py-2 text-[13px] font-bold text-white disabled:opacity-50"
            >
              {busy ? "Зберігаємо…" : "Погоджуюсь"}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}

/** Кругле прев'ю обличчя: фон — те саме фото, збільшене й зсунуте на рамку обличчя (з полями). */
function faceCropStyle(url: string | undefined, box: number[]) {
  if (!url) return {};
  const [x, y, w, h] = box;
  const pad = 0.35;
  const bw = Math.min(1, w * (1 + 2 * pad));
  const bh = Math.min(1, h * (1 + 2 * pad));
  const bx = Math.max(0, Math.min(1 - bw, x - w * pad));
  const by = Math.max(0, Math.min(1 - bh, y - h * pad));
  return {
    backgroundImage: `url(${url})`,
    backgroundSize: `${100 / bw}% ${100 / bh}%`,
    backgroundPosition: `${bw < 1 ? (bx / (1 - bw)) * 100 : 0}% ${bh < 1 ? (by / (1 - bh)) * 100 : 0}%`,
  };
}
