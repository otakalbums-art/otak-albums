"use client";

import { HideableBlock } from "@/app/hidden-blocks";
import { useEffect, useMemo, useState } from "react";
import { PhotoPicker } from "./photo-picker";
import { DualScroll } from "@otak/ui";
import { frameNumber, selectionLock, slotCount, type AlbumVariant, type VariantSlotRow } from "@otak/supabase/album-variants";
import { LinksMessage } from "./links-message";
import { AlbumPhotosDownload } from "./album-photos-download";
import { CrmSheet } from "./crm-sheet";
import { ImportStudents } from "./import-students";
import { Camera, Check, FileText, Gift, IdCard, Lock, MessageSquare, Pencil, Plus, ScanFace, ShoppingBag, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@otak/supabase/browser";
import { classChannel, groupForTime, type Question, type TimeGroup, formatPhone, normalizePhone } from "@otak/supabase/cabinet";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

type Slot = {
  id: string;
  key: string;
  label: string;
  kind: "photo" | "text";
  max_photos: number;
  filled_by: "admin" | "student";
  sort_order: number;
  position_labels?: string[];
};

type SlotPhoto = { id: string; filename: string; url: string | null; rawId?: string | null; rawFilename?: string | null };
type PhotoValue = { kind: "photo"; photos: SlotPhoto[] };
type TextValue = { kind: "text"; answer: string };

type OrderStatus = "not_ordered" | "ordered" | "partially_paid" | "paid" | "free";

type Student = {
  id: string;
  first_name: string;
  last_name: string;
  is_staff: boolean;
  staff_role: string | null;
  order_status: OrderStatus;
  order_amount: number | null;
  paid_amount: number;
  selection_confirmed_at: string | null;
  edit_until?: string | null;
  access_token: string;
  face_search_consent_at?: string | null;
  album_variant_id?: string | null;
  shoot_time: string | null;
  deposit_amount: number | null;
  extra_payment_amount: number | null;
  phone?: string | null;
  answers: Record<string, string>;
  options: { optionId: string; name: string; quantity: number }[];
  photoComments?: { photoId: string; filename: string; comment: string; updatedAt: string }[];
  values: Record<string, PhotoValue | TextValue>;
};

type CatalogOption = { id: string; category: string | null; name: string; price: number | null };

/** Напівпрозора заливка кольором групи — текст лишається читабельним. */
function tint(hex: string, alpha = "40") {
  return `${hex}${alpha}`;
}

const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  not_ordered: "Не замовлено",
  ordered: "Замовлено",
  partially_paid: "Частково оплачено",
  paid: "Оплачено",
  free: "Безкоштовно",
};
const ORDER_STATUS_STYLE: Record<OrderStatus, string> = {
  not_ordered: "bg-line text-ink-soft",
  ordered: "bg-[#FFF4D6] text-[#8A6D00]",
  partially_paid: "bg-[#FFE8D1] text-[#A05A00]",
  paid: "bg-[#E7F7EE] text-ok",
  free: "bg-[#DCEEFF] text-[#0A5FA8]",
};

const STAFF_ROLE_PRESETS = ["Класний керівник", "Директор"];

function isFilled(value: PhotoValue | TextValue | undefined) {
  if (!value) return false;
  return value.kind === "photo" ? value.photos.length > 0 : value.answer.trim().length > 0;
}

/** Компактна шкала прогресу — той самий стиль, що й на дашборді (apps/admin/app/page.tsx). */
function ProgressBar({ done, total }: { done: number; total: number }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="w-[92px]">
      <div className="h-1.5 overflow-hidden rounded-full bg-purple-pale">
        <div className="h-full bg-purple" style={{ width: `${percent}%` }} />
      </div>
      <div className="mt-1 whitespace-nowrap text-[10.5px] text-ink-soft">
        {done}/{total}
      </div>
    </div>
  );
}

/** Клітинка з текстовим слотом — клік перемикає в режим редагування; порожнє значення показане як "-". */
function TextCell({
  value,
  filledByStudent,
  onSave,
}: {
  value: string;
  filledByStudent: boolean;
  onSave: (next: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  async function save() {
    setSaving(true);
    await onSave(draft);
    setSaving(false);
    setEditing(false);
  }

  if (editing) {
    return (
      <div className="flex min-w-[160px] flex-col gap-1">
        <textarea
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={2}
          className="w-full rounded-[7px] border border-line bg-page px-2 py-1 text-[12px] outline-none focus:border-purple focus:bg-white"
        />
        <div className="flex gap-1.5">
          <button onClick={save} disabled={saving} className="text-[11px] font-bold text-purple hover:underline">
            {saving ? "…" : "Зберегти"}
          </button>
          <button onClick={() => setEditing(false)} className="text-[11px] text-ink-soft hover:underline">
            Скасувати
          </button>
        </div>
      </div>
    );
  }

  return (
    <button onClick={() => setEditing(true)} className="min-w-[140px] max-w-[220px] text-left hover:text-purple">
      <span className="text-[12.5px]">{value ? value : "-"}</span>
      {filledByStudent && value && (
        <span className="ml-1.5 rounded-full bg-purple-pale px-1.5 py-0.5 text-[9.5px] font-bold text-purple-deep">
          від учня
        </span>
      )}
    </button>
  );
}

/** Прізвище та ім'я — олівець відкриває виправлення (те саме батьки можуть зробити в кабінеті). */
function NameCell({
  student,
  onSave,
}: {
  student: { first_name: string; last_name: string };
  onSave: (firstName: string, lastName: string) => Promise<string | null>;
}) {
  const [editing, setEditing] = useState(false);
  const [last, setLast] = useState("");
  const [first, setFirst] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <>
        {student.last_name} {student.first_name}
        <button
          onClick={() => {
            setLast(student.last_name);
            setFirst(student.first_name);
            setError(null);
            setEditing(true);
          }}
          aria-label={`Змінити ім'я: ${student.last_name} ${student.first_name}`}
          title="Змінити прізвище та ім'я"
          className="ml-1 inline-flex p-1 align-middle text-ink-soft hover:text-purple"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </>
    );
  }

  const input =
    "w-full rounded-[7px] border border-line bg-page px-2 py-1 text-[12.5px] font-normal outline-none focus:border-purple focus:bg-white";
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setError(null);
        const err = await onSave(first, last);
        setSaving(false);
        if (err) setError(err);
        else setEditing(false);
      }}
      onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
      className="flex min-w-[170px] max-w-[260px] flex-col gap-1"
    >
      <input autoFocus value={last} maxLength={60} onChange={(e) => setLast(e.target.value)} placeholder="Прізвище" aria-label="Прізвище" className={input} />
      <input value={first} maxLength={60} onChange={(e) => setFirst(e.target.value)} placeholder="Ім'я" aria-label="Ім'я" className={input} />
      {error && <span className="whitespace-normal text-[11px] font-semibold text-warn">{error}</span>}
      <span className="flex gap-2.5">
        <button type="submit" disabled={saving || !last.trim() || !first.trim()} className="text-[11.5px] font-bold text-purple hover:underline disabled:opacity-50">
          {saving ? "…" : "Зберегти"}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="text-[11.5px] font-normal text-ink-soft hover:underline">
          Скасувати
        </button>
      </span>
    </form>
  );
}

function PhotoCell({
  photos,
  onEdit,
  count,
  positionLabels = [],
}: {
  photos: SlotPhoto[];
  onEdit: () => void;
  /** Скільки фото потрібно в цьому місці для варіанту дитини (0 — місця немає). */
  count: number;
  positionLabels?: string[];
}) {
  if (count === 0) return <span className="text-[12px] text-ink-soft/60" title="У цьому варіанті альбому місця немає">не потрібно</span>;
  if (photos.length === 0) {
    return (
      <button onClick={onEdit} className="text-[13px] text-ink-soft hover:text-purple">
        - <span className="text-[10.5px]">(0/{count})</span>
      </button>
    );
  }
  const link = "rounded px-1 py-px text-[8.5px] font-bold leading-tight";
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-start gap-1.5">
        {photos.slice(0, Math.max(count, 1)).map((p, i) => (
          <span key={p.id} className="flex w-[64px] flex-col items-center gap-0.5">
            <button
              onClick={onEdit}
              title={`Змінити вибір · ${p.filename}`}
              className="h-[38px] w-[30px] flex-shrink-0 rounded-[5px] border border-line bg-cover bg-center hover:border-purple"
              style={p.url ? { backgroundImage: `url(${p.url})` } : undefined}
            />
            {/* У таблицях записують лише номер кадру: «R1__6486.JPG» -> «6486» */}
            <span className="font-mono text-[12px] font-bold leading-tight text-ink" title={p.filename}>
              {frameNumber(p.filename)}
            </span>
            {positionLabels[i] && (
              <span className="w-full whitespace-normal text-center text-[8.5px] leading-tight text-purple-deep">{positionLabels[i]}</span>
            )}
            <span className="flex gap-0.5">
              <a
                href={`/api/photos/${p.id}/download`}
                title={`Завантажити ${p.filename}`}
                className={`${link} bg-purple-pale text-purple-deep hover:bg-purple hover:text-white`}
              >
                JPEG
              </a>
              {p.rawId ? (
                <a
                  href={`/api/photos/${p.rawId}/download`}
                  title={`Завантажити ${p.rawFilename}`}
                  className={`${link} bg-[#E7F7EE] text-ok hover:bg-ok hover:text-white`}
                >
                  RAW
                </a>
              ) : (
                <span title="RAW цього кадру ще не завантажено на платформу" className={`${link} bg-line text-ink-soft/60 line-through`}>
                  RAW
                </span>
              )}
            </span>
          </span>
        ))}
      </span>
      {photos.length < count && (
        <button onClick={onEdit} className="self-start text-[10.5px] font-semibold text-warn hover:underline">
          Обрано {photos.length} з {count}
        </button>
      )}
    </span>
  );
}

/** Варіант альбому дитини (базовий або розширення з доплатою). */
function VariantCell({
  value,
  variants,
  onChange,
}: {
  value: string | null | undefined;
  variants: AlbumVariant[];
  onChange: (variantId: string | null) => void;
}) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
      className={`max-w-[200px] rounded-[7px] border px-1.5 py-1 text-[12px] font-semibold outline-none focus:border-purple ${
        value ? "border-purple bg-purple-pale text-purple-deep" : "border-line text-ink"
      }`}
    >
      <option value="">Базовий</option>
      {variants
        .filter((v) => v.enabled !== false || v.id === value)
        .map((v) => (
          <option key={v.id} value={v.id}>
            {v.name} (+{v.price} ₴){v.enabled === false ? " — вимкнено" : ""}
          </option>
        ))}
    </select>
  );
}

/** Побажання батьків до фото: «R6__0740.JPG — Прибрати почервоніння». Посилання відкриває оригінал. */
function PhotoCommentsCell({ comments }: { comments: { photoId: string; filename: string; comment: string; updatedAt: string }[] }) {
  if (!comments.length) return <span className="text-[13px] text-ink-soft">-</span>;
  return (
    <div className="flex min-w-[200px] max-w-[320px] flex-col gap-1.5">
      {comments.map((c) => (
        <div key={c.photoId} className="rounded-[8px] bg-purple-pale/60 px-2 py-1 text-[12px] leading-snug">
          <a
            href={`/api/photos/${c.photoId}/download?inline=1`}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-[10.5px] font-semibold text-purple hover:underline"
            title={`Відкрити фото · ${new Date(c.updatedAt).toLocaleString("uk-UA")}`}
          >
            {c.filename}
          </a>
          <div className="text-ink">{c.comment}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * Статус замовлення/оплати + сума + скільки внесено — жива зміна, без
 * окремого режиму редагування. Статус обирає адмін вручну, система сама
 * нічого не перемикає — лише показує залишок (amount - paid) довідково.
 */
function OrderCell({
  status,
  amount,
  paid,
  onChange,
}: {
  status: OrderStatus;
  amount: number | null;
  paid: number;
  onChange: (status: OrderStatus, amount: number | null) => void;
}) {
  const [draftAmount, setDraftAmount] = useState(amount != null ? String(amount) : "");

  useEffect(() => {
    setDraftAmount(amount != null ? String(amount) : "");
  }, [amount]);

  const remaining = amount != null ? amount - paid : null;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <select
          value={status}
          onChange={(e) => {
            const next = e.target.value as OrderStatus;
            onChange(next, next === "free" ? 0 : draftAmount ? Number(draftAmount) : amount);
          }}
          className={`rounded-full border-none px-2 py-1 text-[11px] font-bold outline-none ${ORDER_STATUS_STYLE[status]}`}
        >
          {(Object.keys(ORDER_STATUS_LABEL) as OrderStatus[]).map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {status !== "free" && (
          <>
            <input
              type="number"
              min={0}
              value={draftAmount}
              onChange={(e) => setDraftAmount(e.target.value)}
              onBlur={() => onChange(status, draftAmount ? Number(draftAmount) : null)}
              placeholder="Сума"
              title="Загальна сума"
              className="w-[64px] rounded-[7px] border border-line px-1.5 py-1 text-[11.5px] outline-none focus:border-purple"
            />
            <span className="whitespace-nowrap text-[10.5px] text-ink-soft" title="Завдаток + доплата">
              внесено {paid} ₴
            </span>
          </>
        )}
      </div>
      {status === "free" && <span className="inline-flex items-center gap-1 text-[10.5px] text-ink-soft">
          <Gift className="h-3 w-3" /> не враховується у фінансах
        </span>}
      {status !== "free" && remaining != null && remaining > 0 && (
        <span className="text-[10.5px] text-warn">Залишок: {remaining} ₴</span>
      )}
    </div>
  );
}

/** Сума, що зберігається при виході з поля (завдаток / доплата). */
function MoneyCell({ value, onSave }: { value: number | null; onSave: (next: number | null) => void }) {
  const [draft, setDraft] = useState(value != null ? String(value) : "");
  useEffect(() => {
    setDraft(value != null ? String(value) : "");
  }, [value]);
  return (
    <input
      type="number"
      min={0}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const next = draft === "" ? null : Number(draft);
        if (next !== value) onSave(next);
      }}
      placeholder="-"
      className="w-[72px] rounded-[7px] border border-line px-1.5 py-1 text-[12px] outline-none focus:border-purple"
    />
  );
}

/** Час зйомки — адмін може поставити будь-який; помилка, якщо він зайнятий іншою дитиною. */
/** Номер телефону для «Безпеки» (0033): показ +38 0XX XXX XX XX, введення з 0. */
function PhoneCell({
  value,
  required,
  onSave,
}: {
  value: string | null | undefined;
  required: boolean;
  onSave: (next: string) => Promise<string | null>;
}) {
  const [draft, setDraft] = useState(formatPhone(value));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(formatPhone(value)), [value]);

  async function save() {
    if (draft.trim() === formatPhone(value)) return;
    if (draft.trim() && !normalizePhone(draft)) {
      setError("Номер у форматі 067 123 45 67");
      return;
    }
    setSaving(true);
    const err = await onSave(draft.trim());
    setSaving(false);
    setError(err);
  }

  return (
    <div>
      <input
        value={draft}
        inputMode="tel"
        disabled={saving}
        placeholder={required ? "немає номера" : "067 123 45 67"}
        onChange={(e) => {
          setDraft(e.target.value);
          setError(null);
        }}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className={`w-[170px] rounded-[7px] border px-2 py-1 text-[13px] outline-none focus:border-purple ${
          required && !value ? "border-warn/50 bg-[#FCE4E4]" : "border-line bg-page"
        }`}
      />
      {error && <div className="mt-0.5 text-[11px] font-semibold text-warn">{error}</div>}
    </div>
  );
}

function TimeCell({
  value,
  group,
  onSave,
}: {
  value: string | null;
  group: TimeGroup | null;
  onSave: (next: string | null) => Promise<string | null>;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDraft(value ?? "");
  }, [value]);
  return (
    <div className="flex flex-col gap-0.5">
      <input
        type="time"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={async () => {
          if ((draft || null) === value) return;
          const err = await onSave(draft || null);
          setError(err);
          if (err) setDraft(value ?? "");
        }}
        className="w-[92px] rounded-[7px] border border-line bg-white/80 px-1.5 py-1 text-[12px] outline-none focus:border-purple"
      />
      {group && (
        <span className="max-w-[92px] truncate text-[9.5px] font-bold text-ink">
          {group.name}
        </span>
      )}
      {error && <span className="max-w-[140px] text-[10px] font-semibold leading-tight text-warn">{error}</span>}
    </div>
  );
}

/**
 * Вибір підтверджено: 24 год батьки ще можуть змінювати (до якого часу — в
 * підписі), далі «В роботі». Натискання — знову відкрити редагування дитині.
 */
function ConfirmedBadge({
  confirmedAt,
  editUntil,
  onReopen,
}: {
  confirmedAt: string;
  editUntil?: string | null;
  onReopen: () => void;
}) {
  const { locksAt, locked } = selectionLock(confirmedAt, editUntil);
  const short = (iso: string) =>
    new Date(iso).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <button
      onClick={() => {
        if (
          confirm(
            "Зняти підтвердження й знову відкрити редагування для цієї дитини?\n\nБатьки зможуть змінити фото й анкету, потім мають підтвердити вибір ще раз — і знову матимуть 24 години на зміни."
          )
        )
          onReopen();
      }}
      title={`Підтверджено ${short(confirmedAt)}. ${
        locked ? "Редагування для батьків закрите." : `Батьки можуть змінювати до ${short(locksAt!)}.`
      } Натисніть, щоб знову відкрити редагування.`}
      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold hover:underline ${
        locked ? "bg-purple-pale text-purple-deep" : "bg-[#E7F7EE] text-ok"
      }`}
    >
      {locked ? <Lock className="h-2.5 w-2.5" /> : <Check className="h-2.5 w-2.5" />}
      {locked ? "В роботі" : `Підтверджено · зміни до ${short(locksAt!)}`}
    </button>
  );
}

/** Додаткові послуги дитини: чипи «Назва ×N» + додавання з каталогу. */
function OptionsCell({
  value,
  catalog,
  onSet,
}: {
  value: { optionId: string; name: string; quantity: number }[];
  catalog: CatalogOption[];
  onSet: (optionId: string, quantity: number) => Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const [optionId, setOptionId] = useState("");
  const [qty, setQty] = useState("1");
  const [busy, setBusy] = useState(false);

  async function set(id: string, quantity: number) {
    setBusy(true);
    await onSet(id, quantity);
    setBusy(false);
  }

  return (
    <div className="flex min-w-[150px] max-w-[260px] flex-wrap items-center gap-1">
      {value.map((o) => (
        <span
          key={o.optionId}
          className="inline-flex items-center gap-1 rounded-full bg-[#FFF4D6] py-0.5 pl-2 pr-1 text-[11px] font-semibold text-[#8A6D00]"
        >
          {o.name}
          <select
            value={o.quantity}
            disabled={busy}
            onChange={(e) => set(o.optionId, Number(e.target.value))}
            className="rounded bg-transparent text-[11px] font-bold outline-none"
            title="Кількість"
          >
            {Array.from({ length: Math.max(10, o.quantity) }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                ×{n}
              </option>
            ))}
          </select>
          <button onClick={() => set(o.optionId, 0)} disabled={busy} aria-label="Прибрати послугу" className="hover:text-warn">
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {adding ? (
        <span className="flex flex-wrap items-center gap-1">
          <select
            value={optionId}
            onChange={(e) => setOptionId(e.target.value)}
            className="max-w-[170px] rounded-[7px] border border-line px-1 py-1 text-[11px] outline-none focus:border-purple"
          >
            <option value="">Послуга…</option>
            {catalog
              .filter((c) => !value.some((v) => v.optionId === c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.category ? `${c.category} · ` : ""}
                  {c.name}
                  {c.price != null ? ` — ${c.price} ₴` : ""}
                </option>
              ))}
          </select>
          <input
            type="number"
            min={1}
            max={100}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="w-[44px] rounded-[7px] border border-line px-1 py-1 text-[11px] outline-none focus:border-purple"
          />
          <button
            disabled={!optionId || busy || !(Number(qty) >= 1)}
            onClick={async () => {
              await set(optionId, Number(qty));
              setAdding(false);
              setOptionId("");
              setQty("1");
            }}
            className="rounded-[7px] bg-purple px-2 py-1 text-[11px] font-bold text-white disabled:opacity-50"
          >
            OK
          </button>
          <button onClick={() => setAdding(false)} aria-label="Скасувати" className="text-ink-soft hover:text-warn">
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ) : catalog.length ? (
        <button
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-line px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-soft hover:border-purple hover:text-purple"
        >
          <Plus className="h-3 w-3" /> послуга
        </button>
      ) : (
        <span className="text-[10.5px] text-ink-soft">Каталог порожній</span>
      )}
    </div>
  );
}

const ADD_STUDENT_CUSTOM_ROLE = "__custom__";

/** Рядок-форма додавання учня внизу таблиці — як новий рядок в Excel. */
function AddStudentRow({
  colSpan,
  onAdd,
  asCard = false,
}: {
  colSpan: number;
  onAdd: (firstName: string, lastName: string, staffRole: string | null) => Promise<string | null>;
  asCard?: boolean;
}) {
  const [lastName, setLastName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [roleChoice, setRoleChoice] = useState(""); // "" | preset | ADD_STUDENT_CUSTOM_ROLE
  const [customRole, setCustomRole] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resolvedRole = roleChoice === ADD_STUDENT_CUSTOM_ROLE ? customRole.trim() || null : roleChoice || null;

  async function handleAdd() {
    setSaving(true);
    setError(null);
    const err = await onAdd(firstName, lastName, resolvedRole);
    setSaving(false);
    if (err) {
      setError(err);
      return;
    }
    setFirstName("");
    setLastName("");
    setRoleChoice("");
    setCustomRole("");
  }

  const form = (
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            placeholder="Прізвище"
            className="w-[110px] rounded-[7px] border border-line px-2 py-1 text-[12px] outline-none focus:border-purple"
          />
          <input
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder="Ім'я"
            className="w-[90px] rounded-[7px] border border-line px-2 py-1 text-[12px] outline-none focus:border-purple"
          />
          <select
            value={roleChoice}
            onChange={(e) => setRoleChoice(e.target.value)}
            className="rounded-[7px] border border-line px-1.5 py-1 text-[11px] outline-none focus:border-purple"
          >
            <option value="">— Учень —</option>
            {STAFF_ROLE_PRESETS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
            <option value={ADD_STUDENT_CUSTOM_ROLE}>Додати своє…</option>
          </select>
          {roleChoice === ADD_STUDENT_CUSTOM_ROLE && (
            <input
              value={customRole}
              onChange={(e) => setCustomRole(e.target.value)}
              placeholder="Напр. Завуч"
              className="w-[110px] rounded-[7px] border border-line px-2 py-1 text-[12px] outline-none focus:border-purple"
            />
          )}
          <button
            onClick={handleAdd}
            disabled={!firstName.trim() || !lastName.trim() || saving}
            className="rounded-[7px] bg-purple px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
          >
            {saving ? "…" : "Додати"}
          </button>
          {error && <span className="text-[11px] font-semibold text-warn">{error}</span>}
        </div>
  );
  if (asCard) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-page p-3">
        <div className="mb-2 text-[12px] font-bold text-ink-soft">+ Додати дитину або персонал</div>
        {form}
      </div>
    );
  }
  return (
    <tr className="border-b border-line bg-page/60">
      <td className="sticky left-0 z-10 w-9 min-w-[2.25rem] bg-card bg-page py-2 pl-2 pr-2 text-ink-soft">+</td>
      <td className="sticky left-9 z-10 bg-page pr-3">
        {form}
      </td>
      <td colSpan={colSpan}></td>
    </tr>
  );
}

export function CrmGrid({
  classId,
  title,
  shootDate,
  linksIntro,
  phoneCheckEnabled,
}: {
  classId: string;
  title: string;
  shootDate: string | null;
  linksIntro?: string | null;
  phoneCheckEnabled?: boolean;
}) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [variants, setVariants] = useState<AlbumVariant[]>([]);
  const [variantSlots, setVariantSlots] = useState<VariantSlotRow[]>([]);
  const [students, setStudents] = useState<Student[] | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [timeGroups, setTimeGroups] = useState<TimeGroup[]>([]);
  const [optionCatalog, setOptionCatalog] = useState<CatalogOption[]>([]);
  const [pickerFor, setPickerFor] = useState<{ studentId: string; slot: Slot } | null>(null);
  // Вигляд на комп'ютері: «Таблиця» (як Google-таблиця фотографа) або «Детально».
  const [view, setView] = useState<"sheet" | "detailed">("sheet");
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  // «Безпека» (0033) — перемикач угорі сторінки шле подію, щоб підсвітити порожні номери.
  const [phoneCheck, setPhoneCheck] = useState(!!phoneCheckEnabled);
  useEffect(() => {
    const on = (e: Event) => setPhoneCheck(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener("otak:phone-check", on);
    return () => window.removeEventListener("otak:phone-check", on);
  }, []);
  useEffect(() => {
    try {
      if (localStorage.getItem("otak-crm-view") === "detailed") setView("detailed");
    } catch {}
  }, []);
  function changeView(next: "sheet" | "detailed") {
    setView(next);
    try {
      localStorage.setItem("otak-crm-view", next);
    } catch {}
  }

  // Відкрита картка дитини (?student=<id> — напр. з розділу «Редагування»).
  const [cardFor, setCardFor] = useState<string | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("student");
    if (id) setCardFor(id);
  }, []);

  function openCard(id: string) {
    setCardFor(id);
    const url = new URL(window.location.href);
    url.searchParams.set("student", id);
    window.history.replaceState(null, "", url);
  }
  function closeCard() {
    setCardFor(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("student");
    window.history.replaceState(null, "", url);
  }

  useEffect(() => {
    if (!cardFor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pickerFor) closeCard();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardFor, pickerFor]);

  function refetch() {
    return fetch(`/api/classes/${classId}/crm`)
      .then((r) => r.json())
      .then((data) => {
        setSlots(data.slots ?? []);
        setVariants(data.variants ?? []);
        setVariantSlots(data.variantSlots ?? []);
        setStudents(data.students ?? []);
        setQuestions(data.questions ?? []);
        setTimeGroups(data.timeGroups ?? []);
        setOptionCatalog(data.optionCatalog ?? []);
        setHiddenColumns(data.hiddenColumns ?? []);
      });
  }

  useEffect(() => {
    refetch();
    // Зміни від батьків (кабінет) і інших адмінів — без перезавантаження сторінки.
    const supabase = createSupabaseBrowserClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(classChannel(classId))
      .on("broadcast", { event: "changed" }, () => {
        clearTimeout(timer);
        timer = setTimeout(refetch, 300);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);

  /** Приховані колонки «Таблиці» — одразу на екрані, потім у базу. */
  async function saveHiddenColumns(next: string[]) {
    setHiddenColumns(next);
    await fetch(`/api/classes/${classId}/crm-columns`, { method: "PUT", body: JSON.stringify({ hidden: next }) }).catch(() => {});
  }

  async function saveAnswer(studentId: string, slotId: string, answer: string) {
    await fetch(`/api/students/${studentId}/slots/${slotId}/answer`, {
      method: "PUT",
      body: JSON.stringify({ answer }),
    });
    setStudents((prev) =>
      (prev ?? []).map((s) => (s.id === studentId ? { ...s, values: { ...s.values, [slotId]: { kind: "text", answer } } } : s))
    );
  }

  async function saveOrder(studentId: string, status: OrderStatus, amount: number | null) {
    setStudents((prev) =>
      (prev ?? []).map((s) => (s.id === studentId ? { ...s, order_status: status, order_amount: amount } : s))
    );
    const res = await fetch(`/api/students/${studentId}/order`, {
      method: "PUT",
      body: JSON.stringify({ status, amount }),
    });
    const data = await res.json().catch(() => null);
    // Сервер міг сам підставити дефолтну суму (з ціни типу альбому) — синхронізуємось.
    if (data) await refetch();
  }

  async function saveQuestionAnswer(studentId: string, key: string, answer: string) {
    await fetch(`/api/students/${studentId}/answers`, { method: "PUT", body: JSON.stringify({ key, answer }) });
    setStudents((prev) =>
      (prev ?? []).map((s) => (s.id === studentId ? { ...s, answers: { ...s.answers, [key]: answer } } : s))
    );
  }

  /** Повертає текст помилки або null. */
  async function patchStudent(studentId: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/students/${studentId}`, { method: "PATCH", body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return (data.error as string) ?? "Не вдалося зберегти";
    await refetch();
    return null;
  }

  async function setStudentOption(studentId: string, optionId: string, quantity: number) {
    await fetch(`/api/students/${studentId}/options`, { method: "PUT", body: JSON.stringify({ optionId, quantity }) });
    await refetch();
  }

  async function savePhotos(studentId: string, slot: Slot, photoIds: string[]) {
    await fetch(`/api/students/${studentId}/slots/${slot.id}/photos`, {
      method: "PUT",
      body: JSON.stringify({ photoIds }),
    });
    setPickerFor(null);
    // Найпростіше й найнадійніше — перезапитати грід, щоб отримати свіжі
    // filename/signed url обраних фото без дублювання логіки маппінгу тут.
    await refetch();
  }

  async function handleAddStudent(firstName: string, lastName: string, staffRole: string | null) {
    const res = await fetch(`/api/classes/${classId}/students`, {
      method: "POST",
      body: JSON.stringify({ firstName, lastName, staffRole }),
    });
    const data = await res.json();
    if (!res.ok) return data.error ?? "Не вдалося додати учня";
    await refetch();
    return null;
  }

  async function handleDeleteStudent(studentId: string, name: string) {
    if (!confirm(`Видалити "${name}" із класу? Усі його фото-слоти й відповіді теж зникнуть.`)) return;
    await fetch(`/api/students/${studentId}`, { method: "DELETE" });
    await refetch();
  }

  const countFor = (student: Student, slot: Slot) =>
    slot.kind === "photo" ? slotCount(slot, student.album_variant_id, variantSlots) : 1;
  const progressByStudent = useMemo(() => {
    if (!slots || !students) return new Map<string, { done: number; total: number }>();
    const map = new Map<string, { done: number; total: number }>();
    for (const s of students) {
      const needed = slots.filter((slot) => (slot.kind === "photo" ? slotCount(slot, s.album_variant_id, variantSlots) > 0 : true));
      const done = needed.filter((slot) => {
        const v = s.values[slot.id];
        if (slot.kind !== "photo") return isFilled(v);
        return v?.kind === "photo" && v.photos.length >= slotCount(slot, s.album_variant_id, variantSlots);
      }).length;
      map.set(s.id, { done, total: needed.length });
    }
    return map;
  }, [slots, students, variantSlots]);

  if (slots === null || students === null) {
    return <p className="text-sm text-ink-soft">Завантажуємо…</p>;
  }

  const hasSlots = slots.length > 0;

  /** Картка дитини: на телефоні — список карток; на комп'ютері — у вікні (кнопка біля імені, ?student=id). */
  function renderCard(student: Student, i: number, inModal = false) {
    if (!slots) return null;
          const g = groupForTime(timeGroups, student.shoot_time);
          const label = "mb-1 text-[10.5px] font-bold uppercase tracking-wide text-ink-soft";
          return (
            <div key={student.id} className={`overflow-hidden bg-card ${inModal ? "rounded-2xl" : "rounded-xl border border-line"}`}>
              <div className="flex items-start gap-2 border-b border-line p-3" style={g ? { background: tint(g.color, "26") } : undefined}>
                <span className="mt-1 w-5 text-[12px] text-ink-soft">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-bold leading-snug">
                    <NameCell
                      student={student}
                      onSave={(firstName, lastName) => patchStudent(student.id, { firstName, lastName })}
                    />
                    {student.staff_role && (
                      <span className="ml-1.5 rounded-full bg-line px-1.5 py-0.5 align-middle text-[9.5px] font-bold text-ink-soft">
                        {student.staff_role}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {student.face_search_consent_at && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#E7F7EE] px-1.5 py-0.5 text-[10px] font-bold text-ok">
                        <ScanFace className="h-3 w-3" /> згода
                      </span>
                    )}
                    {student.selection_confirmed_at && (
                      <ConfirmedBadge
                        confirmedAt={student.selection_confirmed_at}
                        editUntil={student.edit_until}
                        onReopen={() => patchStudent(student.id, { reopenSelection: true })}
                      />
                    )}
                  </div>
                </div>
                {inModal ? (
                  <button onClick={closeCard} aria-label="Закрити картку" className="p-1.5 text-ink-soft hover:text-ink">
                    <X className="h-5 w-5" />
                  </button>
                ) : (
                  <button
                    onClick={() => handleDeleteStudent(student.id, `${student.last_name} ${student.first_name}`)}
                    aria-label="Видалити"
                    className="p-1.5 text-ink-soft hover:text-warn"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="grid gap-3 p-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <div className={label}>Час</div>
                    <TimeCell
                      value={student.shoot_time}
                      group={g}
                      onSave={(next) => patchStudent(student.id, { shootTime: next })}
                    />
                  </div>
                  <div>
                    <div className={label}>Номер телефону</div>
                    <PhoneCell
                      value={student.phone}
                      required={phoneCheck && !student.is_staff}
                      onSave={(next) => patchStudent(student.id, { phone: next })}
                    />
                  </div>
                  {hasSlots && (
                    <div className="min-w-[120px] flex-1">
                      <div className={label}>Прогрес</div>
                      <ProgressBar done={progressByStudent.get(student.id)?.done ?? 0} total={progressByStudent.get(student.id)?.total ?? slots.length} />
                    </div>
                  )}
                </div>
                {variants.length > 0 && (
                  <div>
                    <div className={label}>Варіант альбому</div>
                    <VariantCell
                      value={student.album_variant_id}
                      variants={variants}
                      onChange={(v) => patchStudent(student.id, { albumVariantId: v })}
                    />
                  </div>
                )}
                <div>
                  <div className={label}>Замовлення</div>
                  <OrderCell
                    status={student.order_status}
                    amount={student.order_amount}
                    paid={student.paid_amount}
                    onChange={(status, amount) => saveOrder(student.id, status, amount)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className={label}>Завдаток</div>
                    <MoneyCell value={student.deposit_amount} onSave={(v) => patchStudent(student.id, { depositAmount: v })} />
                  </div>
                  <div>
                    <div className={label}>Доплата</div>
                    <MoneyCell
                      value={student.extra_payment_amount}
                      onSave={(v) => patchStudent(student.id, { extraPaymentAmount: v })}
                    />
                  </div>
                </div>
                <div>
                  <div className={label}>Додатково</div>
                  <OptionsCell
                    value={student.options}
                    catalog={optionCatalog}
                    onSet={(optionId, quantity) => setStudentOption(student.id, optionId, quantity)}
                  />
                </div>
                {(student.photoComments?.length ?? 0) > 0 && (
                  <div>
                    <div className={label}>Побажання до фото</div>
                    <PhotoCommentsCell comments={student.photoComments ?? []} />
                  </div>
                )}
                {slots.map((slot) => {
                  const value = student.values[slot.id];
                  return (
                    <div key={slot.id}>
                      <div className={label}>{slot.label}</div>
                      {slot.kind === "photo" ? (
                        <PhotoCell
                          photos={value?.kind === "photo" ? value.photos : []}
                          onEdit={() => setPickerFor({ studentId: student.id, slot })}
                          count={countFor(student, slot)}
                          positionLabels={slot.position_labels}
                        />
                      ) : (
                        <TextCell
                          value={value?.kind === "text" ? value.answer : ""}
                          filledByStudent={slot.filled_by === "student"}
                          onSave={(next) => saveAnswer(student.id, slot.id, next)}
                        />
                      )}
                    </div>
                  );
                })}
                {questions.length > 0 && (
                  <details open={inModal} className="rounded-[10px] bg-page px-3 py-2">
                    <summary className="cursor-pointer text-[12px] font-bold text-ink-soft">
                      Анкета ({questions.filter((q) => (student.answers[q.key] ?? "").trim()).length}/{questions.length})
                    </summary>
                    <div className="mt-2 grid gap-2.5">
                      {questions.map((q) => (
                        <div key={q.key}>
                          <div className={label}>{q.label}</div>
                          <TextCell
                            value={student.answers[q.key] ?? ""}
                            filledByStudent={false}
                            onSave={(next) => saveQuestionAnswer(student.id, q.key, next)}
                          />
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            </div>
          );
  }

  const cardStudent = cardFor ? students.find((s) => s.id === cardFor) : undefined;

  // Колонки після імені: прогрес (лише зі слотами), замовлення, завдаток, доплата, слоти, анкета.
  const extraCols = (hasSlots ? 1 : 0) + (variants.length > 0 ? 1 : 0) + 5 + slots.length + questions.length;

  return (
    <div>
      <HideableBlock id="crm.links" title="Повідомлення з посиланнями" barClassName="mb-4">
        <LinksMessage students={students} timeGroups={timeGroups} title={title} shootDate={shootDate} introTemplate={linksIntro} />
      </HideableBlock>
      {slots.some((s) => s.kind === "photo") && (
        <HideableBlock id="crm.download" title="Завантаження альбому" barClassName="mb-4">
          <AlbumPhotosDownload classId={classId} />
        </HideableBlock>
      )}
      <HideableBlock id="crm.import" title="Імпорт учнів" barClassName="mb-4">
      <ImportStudents
        classId={classId}
        hasTimeGroups={timeGroups.length > 0}
        hasShootDate={!!shootDate}
        onDone={async (settingsChanged) => {
          // Нові часові групи/дата показуються в панелі налаштувань — перечитуємо сторінку.
          if (settingsChanged) window.location.reload();
          else await refetch();
        }}
      />
      </HideableBlock>
      {/* Телефон: кожна дитина — картка з тими самими полями, що й рядок таблиці. */}
      <div className="flex flex-col gap-3 md:hidden">
        {students.map((student, i) => renderCard(student, i))}
        <AddStudentRow colSpan={0} onAdd={handleAddStudent} asCard />
      </div>

      <div className="mb-3 hidden items-center gap-2 md:flex">
        <div className="flex rounded-full border border-line bg-card p-[3px]">
          {(
            [
              ["sheet", "Таблиця"],
              ["detailed", "Детально"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => changeView(key)}
              className={`rounded-full px-4 py-1.5 text-[12.5px] font-semibold ${
                view === key ? "bg-purple text-white" : "text-ink-soft hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[11.5px] text-ink-soft">
          {view === "sheet" ? "Вигляд як у таблиці фотографа" : "Усі поля: варіант, замовлення, послуги, побажання"}
        </span>
      </div>

      {view === "sheet" && (
        <div className="hidden md:block">
          <CrmSheet
            hiddenColumns={hiddenColumns}
            onHiddenChange={saveHiddenColumns}
            title={title}
            slots={slots}
            questions={questions}
            students={students}
            timeGroups={timeGroups}
            countFor={(student, slotId) => {
              const slot = slots.find((x) => x.id === slotId);
              return slot ? countFor(student as Student, slot) : 0;
            }}
            onPatch={patchStudent}
            onAnswer={saveAnswer}
            onQuestion={saveQuestionAnswer}
            onPickPhotos={(studentId, slotId) => {
              const slot = slots.find((x) => x.id === slotId);
              if (slot) setPickerFor({ studentId, slot });
            }}
            onOpenCard={openCard}
            phoneRequired={phoneCheck}
          />
          <div className="mt-3 max-w-xl">
            <AddStudentRow colSpan={0} onAdd={handleAddStudent} asCard />
          </div>
        </div>
      )}

      <div className={view === "sheet" ? "hidden" : "hidden md:block"}>
      <DualScroll>
      <table className="min-w-max border-collapse text-[13px]">
        <thead>
          <tr className="border-b-[1.5px] border-line text-left text-[11px] font-bold text-ink-soft">
            {/* № і ім'я закріплені зліва — решта колонок прокручується під ними */}
            <th className="sticky left-0 z-10 w-9 min-w-[2.25rem] bg-card py-2.5 pr-3">#</th>
            <th className="sticky left-9 z-10 bg-card shadow-[6px_0_8px_-6px_rgba(0,0,0,0.15)] whitespace-nowrap pl-2 pr-5">Прізвище та ім'я</th>
            {hasSlots && <th className="whitespace-nowrap pr-5">Прогрес</th>}
            {variants.length > 0 && <th className="whitespace-nowrap pr-5">Варіант альбому</th>}
            <th className="whitespace-nowrap pr-5">Замовлення</th>
            <th className="whitespace-nowrap pr-3">Завдаток</th>
            <th className="whitespace-nowrap pr-5">Доплата</th>
            <th className="whitespace-nowrap pr-5">
              <span className="inline-flex items-center gap-1">
                <ShoppingBag className="h-3.5 w-3.5" /> Додатково
              </span>
            </th>
            <th className="whitespace-nowrap pr-5">
              <span className="inline-flex items-center gap-1">
                <MessageSquare className="h-3.5 w-3.5" /> Побажання до фото
              </span>
            </th>
            {slots.map((slot) => (
              <th key={slot.id} className="whitespace-nowrap px-3">
                <span className="inline-flex items-center gap-1">
                  {slot.kind === "photo" ? <Camera className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                  {slot.label}
                </span>
              </th>
            ))}
            {questions.map((q) => (
              <th key={q.key} className="whitespace-nowrap px-3">
                {q.label}
              </th>
            ))}
            <th className="px-3"></th>
          </tr>
        </thead>
        <tbody>
          {students.map((student, i) => (
            <tr key={student.id} className="border-b border-line align-middle">
              {/* Колір часової групи — смужкою зліва (сам час зйомки в таблиці не показуємо). */}
              <td
                className="sticky left-0 z-10 w-9 min-w-[2.25rem] bg-card py-3 pl-2 pr-3 text-ink-soft"
                style={(() => {
                  const g = groupForTime(timeGroups, student.shoot_time);
                  return g ? { boxShadow: `inset 4px 0 ${g.color}` } : undefined;
                })()}
                title={(() => {
                  const g = groupForTime(timeGroups, student.shoot_time);
                  return student.shoot_time ? `${student.shoot_time}${g ? ` · ${g.name}` : ""}` : undefined;
                })()}
              >
                {i + 1}
              </td>
              <td className="sticky left-9 z-10 bg-card shadow-[6px_0_8px_-6px_rgba(0,0,0,0.15)] whitespace-nowrap py-2 pl-2 pr-5 font-semibold">
                <NameCell
                  student={student}
                  onSave={(firstName, lastName) => patchStudent(student.id, { firstName, lastName })}
                />
                <button
                  onClick={() => openCard(student.id)}
                  title="Відкрити картку учня"
                  aria-label="Відкрити картку учня"
                  className="ml-1 inline-flex items-center rounded-full p-1 align-middle text-ink-soft hover:bg-purple-pale hover:text-purple-deep"
                >
                  <IdCard className="h-3.5 w-3.5" />
                </button>
                {student.staff_role && (
                  <span className="ml-1.5 rounded-full bg-line px-1.5 py-0.5 text-[9.5px] font-bold text-ink-soft">
                    {student.staff_role}
                  </span>
                )}
                {student.face_search_consent_at && (
                  <span
                    title={`Батьки погодились на пошук дитини за обличчям ${new Date(student.face_search_consent_at).toLocaleString("uk-UA")}`}
                    className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-[#E7F7EE] px-1.5 py-0.5 align-middle text-[10px] font-bold text-ok"
                  >
                    <ScanFace className="h-3 w-3" /> згода
                  </span>
                )}
              </td>
              {hasSlots && (
              <td className="whitespace-nowrap pr-5">
                <ProgressBar done={progressByStudent.get(student.id)?.done ?? 0} total={progressByStudent.get(student.id)?.total ?? slots.length} />
                {student.selection_confirmed_at && (
                  <div className="mt-1">
                    <ConfirmedBadge
                      confirmedAt={student.selection_confirmed_at}
                        editUntil={student.edit_until}
                      onReopen={() => patchStudent(student.id, { reopenSelection: true })}
                    />
                  </div>
                )}
              </td>
              )}
              {variants.length > 0 && (
                <td className="pr-5">
                  <VariantCell
                    value={student.album_variant_id}
                    variants={variants}
                    onChange={(v) => patchStudent(student.id, { albumVariantId: v })}
                  />
                </td>
              )}
              <td className="whitespace-nowrap pr-5">
                <OrderCell
                  status={student.order_status}
                  amount={student.order_amount}
                  paid={student.paid_amount}
                  onChange={(status, amount) => saveOrder(student.id, status, amount)}
                />
              </td>
              <td className="pr-3">
                <MoneyCell value={student.deposit_amount} onSave={(v) => patchStudent(student.id, { depositAmount: v })} />
              </td>
              <td className="pr-5">
                <MoneyCell
                  value={student.extra_payment_amount}
                  onSave={(v) => patchStudent(student.id, { extraPaymentAmount: v })}
                />
              </td>
              <td className="pr-5">
                <OptionsCell
                  value={student.options}
                  catalog={optionCatalog}
                  onSet={(optionId, quantity) => setStudentOption(student.id, optionId, quantity)}
                />
              </td>
              <td className="py-2 pr-5 align-top">
                <PhotoCommentsCell comments={student.photoComments ?? []} />
              </td>
              {slots.map((slot) => {
                const value = student.values[slot.id];
                return (
                  <td key={slot.id} className={`px-3 py-3 ${slot.kind === "photo" ? "whitespace-nowrap" : ""}`}>
                    {slot.kind === "photo" ? (
                      <PhotoCell
                        photos={value?.kind === "photo" ? value.photos : []}
                        onEdit={() => setPickerFor({ studentId: student.id, slot })}
                        count={countFor(student, slot)}
                        positionLabels={slot.position_labels}
                      />
                    ) : (
                      <TextCell
                        value={value?.kind === "text" ? value.answer : ""}
                        filledByStudent={slot.filled_by === "student"}
                        onSave={(next) => saveAnswer(student.id, slot.id, next)}
                      />
                    )}
                  </td>
                );
              })}
              {questions.map((q) => (
                <td key={q.key} className="px-3 py-3">
                  <TextCell
                    value={student.answers[q.key] ?? ""}
                    filledByStudent={false}
                    onSave={(next) => saveQuestionAnswer(student.id, q.key, next)}
                  />
                </td>
              ))}
              <td className="px-3">
                <button
                  onClick={() => handleDeleteStudent(student.id, `${student.last_name} ${student.first_name}`)}
                  aria-label="Видалити учня"
                  className="text-[12px] text-ink-soft hover:text-warn"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </td>
            </tr>
          ))}
          <AddStudentRow colSpan={extraCols + 1} onAdd={handleAddStudent} />
        </tbody>
      </table>
      </DualScroll>
      </div>

      {students.length === 0 && <p className="mt-4 text-sm text-ink-soft">У класі ще немає учнів — додай нижче.</p>}

      {cardStudent && (
        <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-6" onClick={closeCard}>
          <div className="w-full max-w-[640px] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {renderCard(cardStudent, students.indexOf(cardStudent), true)}
          </div>
        </div>
      )}

      {pickerFor && (
        <PhotoPicker
          classId={classId}
          studentId={pickerFor.studentId}
          slotLabel={pickerFor.slot.label}
          maxPhotos={Math.max(
            1,
            countFor(students.find((s) => s.id === pickerFor.studentId) ?? ({} as Student), pickerFor.slot)
          )}
          initialPhotoIds={
            ((students.find((s) => s.id === pickerFor.studentId)?.values[pickerFor.slot.id] as PhotoValue | undefined)
              ?.photos ?? []).map((p) => p.id)
          }
          onSave={(photoIds) => savePhotos(pickerFor.studentId, pickerFor.slot, photoIds)}
          onClose={() => setPickerFor(null)}
        />
      )}
    </div>
  );
}
