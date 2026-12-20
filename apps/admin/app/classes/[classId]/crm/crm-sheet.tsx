"use client";

import { useEffect, useRef, useState } from "react";
import { frameNumber } from "@otak/supabase/album-variants";
import { groupForTime, type Question, type TimeGroup } from "@otak/supabase/cabinet";
import { DualScroll } from "@otak/ui";
import { Check, Copy, Download } from "lucide-react";

/**
 * CRM класу у вигляді «як у Google-таблиці фотографа»: щільні рядки, кольорові
 * колонки, номери кадрів замість мініатюр. Підсумки завдатку/доплати внизу,
 * персонал — окремою таблицею. Клітинки редагуються натисканням.
 */

type SheetSlot = { id: string; label: string; kind: "photo" | "text" };
type SheetStudent = {
  id: string;
  first_name: string;
  last_name: string;
  is_staff: boolean;
  staff_role: string | null;
  shoot_time: string | null;
  deposit_amount: number | null;
  extra_payment_amount: number | null;
  answers: Record<string, string>;
  values: Record<string, { kind: "photo"; photos: { filename: string }[] } | { kind: "text"; answer: string }>;
};

/** Колір заголовка й клітинок для колонок анкети/текстів — по колу. */
const TEXT_TINTS: [string, string][] = [
  ["#DDE5EE", "#EEF2F6"],
  ["#F4D3DA", "#FBEDF0"],
  ["#FFF2CC", "#FFF9E6"],
  ["#D6E6F5", "#EEF5FB"],
  ["#F2C4BC", "#FBE5E1"],
  ["#D9EAD3", "#EEF7EA"],
];
const PHOTO_HEAD = ["#CFE2F3", "#D9D2E9"];
const FILLED = "#D9EAD3";
const MISSING = "#E6DFF2";

const cellBase = "border-b border-r border-[#DADDE3] px-2 py-1 align-middle";
const mono = "font-mono text-[11.5px]";

/** Клітинка, що стає полем вводу після натискання. Enter/вихід — зберегти, Esc — скасувати. */
function EditCell({
  value,
  onSave,
  className = "",
  style,
  align = "left",
  inputMode,
  placeholder,
  wrap = false,
}: {
  value: string;
  onSave: (next: string) => Promise<string | null> | void;
  className?: string;
  style?: React.CSSProperties;
  align?: "left" | "right";
  inputMode?: "numeric" | "text";
  placeholder?: string;
  wrap?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  useEffect(() => {
    if (editing) ref.current?.select();
  }, [editing]);

  async function commit() {
    setEditing(false);
    if (draft === value) return;
    const err = await onSave(draft);
    setError(err || null);
  }

  return (
    <td
      className={`${
        editing ? "border-b border-r border-[#DADDE3] p-0" : `${cellBase} cursor-text hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-purple`
      } ${className}`}
      style={style}
      title={error ?? (wrap ? undefined : value || undefined)}
      onClick={() => !editing && setEditing(true)}
    >
      {editing ? (
        <input
          ref={ref}
          value={draft}
          inputMode={inputMode}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setDraft(value);
              setEditing(false);
            }
          }}
          className={`h-full w-full min-w-[60px] border-2 border-purple bg-white px-2 py-1 text-[12.5px] outline-none ${align === "right" ? "text-right" : ""}`}
        />
      ) : (
        <div className={`${wrap ? "" : "truncate"} ${align === "right" ? "text-right" : ""} ${error ? "text-warn" : ""}`}>
          {value || <span className="text-ink-soft/50">{placeholder ?? ""}</span>}
        </div>
      )}
    </td>
  );
}

function CopyName({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
      aria-label={`Скопіювати «${text}»`}
      title="Скопіювати прізвище та ім'я"
      className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-[#3F6B2E] hover:bg-white/60"
    >
      {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

const money = (v: number | null) => (v == null ? "" : String(v));
const fmt = (n: number) => n.toLocaleString("uk-UA").replace(/\u00a0/g, " ");

export function CrmSheet({
  title,
  slots,
  questions,
  students,
  timeGroups,
  countFor,
  onPatch,
  onAnswer,
  onQuestion,
  onPickPhotos,
  onOpenCard,
}: {
  title: string;
  slots: SheetSlot[];
  questions: Question[];
  students: SheetStudent[];
  timeGroups: TimeGroup[];
  countFor: (student: SheetStudent, slotId: string) => number;
  onPatch: (studentId: string, body: Record<string, unknown>) => Promise<string | null>;
  onAnswer: (studentId: string, slotId: string, answer: string) => Promise<void>;
  onQuestion: (studentId: string, key: string, answer: string) => Promise<void>;
  onPickPhotos: (studentId: string, slotId: string) => void;
  onOpenCard: (studentId: string) => void;
}) {
  const photoSlots = slots.filter((s) => s.kind === "photo");
  const textSlots = slots.filter((s) => s.kind === "text");
  // Порядок колонок як у таблиці фотографа: фото, далі тексти й анкета.
  const textCols = [
    ...textSlots.map((s) => ({ key: `slot:${s.id}`, label: s.label })),
    ...questions.map((q) => ({ key: `q:${q.key}`, label: q.label })),
  ];
  const kids = students.filter((s) => !s.is_staff);
  const staff = students.filter((s) => s.is_staff);

  const textValue = (s: SheetStudent, key: string) => {
    if (key.startsWith("q:")) return s.answers[key.slice(2)] ?? "";
    const v = s.values[key.slice(5)];
    return v?.kind === "text" ? v.answer : "";
  };
  const saveText = (s: SheetStudent, key: string, next: string) =>
    key.startsWith("q:") ? onQuestion(s.id, key.slice(2), next) : onAnswer(s.id, key.slice(5), next);

  const saveMoney = (s: SheetStudent, field: "depositAmount" | "extraPaymentAmount") => (next: string) => {
    const t = next.replace(/\s/g, "").replace(",", ".");
    if (t && !(Number(t) >= 0)) return Promise.resolve("Невірна сума");
    return onPatch(s.id, { [field]: t === "" ? null : Number(t) });
  };
  const saveTime = (s: SheetStudent) => (next: string) => {
    const t = next.trim().replace(".", ":");
    const m = t.match(/^(\d{1,2}):(\d{2})$/);
    if (t && !m) return Promise.resolve("Час у форматі 14:07");
    return onPatch(s.id, { shootTime: m ? `${m[1].padStart(2, "0")}:${m[2]}` : null });
  };

  const photoText = (s: SheetStudent, slotId: string) => {
    const v = s.values[slotId];
    return v?.kind === "photo" ? v.photos.map((p) => frameNumber(p.filename)).join(", ") : "";
  };

  function exportCsv() {
    const q = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["№", "Час", "Завдаток", "Доплата", "Прізвище та ім'я", "Роль", ...photoSlots.map((s) => s.label), ...textCols.map((c) => c.label)];
    const lines = [head.map(q).join(";")];
    [...kids, ...staff].forEach((s, i) =>
      lines.push(
        [
          s.is_staff ? "" : i + 1,
          s.shoot_time ?? "",
          s.deposit_amount ?? "",
          s.extra_payment_amount ?? "",
          `${s.last_name} ${s.first_name}`,
          s.staff_role ?? "",
          ...photoSlots.map((p) => photoText(s, p.id)),
          ...textCols.map((c) => textValue(s, c.key)),
        ]
          .map(q)
          .join(";")
      )
    );
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/[\\/:*?"<>|]+/g, " ")} — CRM.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function header(staffTable: boolean) {
    const th = "border-b border-r border-[#A9ADB6] px-2 py-1.5 text-left text-[12px] font-bold text-ink whitespace-nowrap";
    return (
      <thead>
        <tr>
          <th scope="col" className={`${th} w-10 bg-[#EFE4F4] text-right`}>{staffTable ? "" : "№"}</th>
          <th scope="col" className={`${th} w-14 bg-[#EFE4F4]`}>Час</th>
          <th scope="col" className={`${th} w-20 bg-[#EFE4F4]`}>Завдаток</th>
          <th scope="col" className={`${th} w-20 bg-[#EFE4F4]`}>Доплата</th>
          <th scope="col" className={`${th} sticky left-0 z-10 min-w-[190px] bg-[#93C47D] shadow-[6px_0_8px_-6px_rgba(0,0,0,0.25)]`}>{staffTable ? "Персонал" : "Прізвище та ім'я"}</th>
          {photoSlots.map((s, i) => (
            <th key={s.id} scope="col" className={`${th} min-w-[120px]`} style={{ background: PHOTO_HEAD[i % PHOTO_HEAD.length] }}>
              {s.label}
            </th>
          ))}
          {textCols.map((c, i) => (
            <th key={c.key} scope="col" className={`${th} min-w-[130px] max-w-[240px]`} style={{ background: TEXT_TINTS[i % TEXT_TINTS.length][0] }}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
    );
  }

  function row(s: SheetStudent, i: number) {
    const g = groupForTime(timeGroups, s.shoot_time);
    const name = `${s.last_name} ${s.first_name}`;
    return (
      <tr key={s.id}>
        <th
          scope="row"
          className={`${cellBase} bg-page text-right text-[12px] font-semibold text-ink-soft`}
          style={g ? { boxShadow: `inset 4px 0 0 ${g.color}` } : undefined}
          title={g ? `Група: ${g.name}` : undefined}
        >
          {s.is_staff ? "" : i + 1}
        </th>
        <EditCell value={s.shoot_time ?? ""} onSave={saveTime(s)} className="text-ink-soft" placeholder="—" />
        <EditCell value={money(s.deposit_amount)} onSave={saveMoney(s, "depositAmount")} className="bg-[#F3F8F0]" align="right" inputMode="numeric" />
        <EditCell value={money(s.extra_payment_amount)} onSave={saveMoney(s, "extraPaymentAmount")} className="bg-[#F3F8F0]" align="right" inputMode="numeric" />
        {/* Ім'я лишається видимим при прокрутці вправо. */}
        <td className={`${cellBase} sticky left-0 z-[5] bg-[#B6D7A8] shadow-[6px_0_8px_-6px_rgba(0,0,0,0.25)]`}>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onOpenCard(s.id)}
              title="Відкрити картку учня"
              className="min-w-0 flex-1 truncate text-left font-bold text-ink hover:underline"
            >
              {name}
              {s.staff_role && <span className="ml-1 font-normal text-[#3F5A33]">· {s.staff_role}</span>}
            </button>
            <CopyName text={name} />
          </div>
        </td>
        {photoSlots.map((p) => {
          const v = s.values[p.id];
          const have = v?.kind === "photo" ? v.photos.length : 0;
          const need = countFor(s, p.id);
          const text = photoText(s, p.id);
          return (
            <td
              key={p.id}
              onClick={() => onPickPhotos(s.id, p.id)}
              title={need ? `${have} з ${need} — натисніть, щоб обрати фото` : "Для варіанта альбому цієї дитини місця немає"}
              className={`${cellBase} ${mono} cursor-pointer whitespace-nowrap text-right hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-purple`}
              style={{ background: need === 0 ? "#F4F5F7" : have >= need ? FILLED : MISSING }}
            >
              {text || <span className="text-ink-soft/60">{need ? `0/${need}` : "—"}</span>}
            </td>
          );
        })}
        {textCols.map((c, i) => (
          <EditCell
            key={c.key}
            value={textValue(s, c.key)}
            onSave={async (next) => {
              await saveText(s, c.key, next);
              return null;
            }}
            className="max-w-[240px]"
            style={{ background: TEXT_TINTS[i % TEXT_TINTS.length][1] }}
          />
        ))}
      </tr>
    );
  }

  const sumDeposit = kids.reduce((a, s) => a + (s.deposit_amount ?? 0), 0);
  const sumExtra = kids.reduce((a, s) => a + (s.extra_payment_amount ?? 0), 0);
  const tableClass = "w-max min-w-full border-separate border-spacing-0 overflow-clip rounded-lg border border-[#A9ADB6] bg-white text-[12.5px]";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-ink-soft">
        <span className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-[3px] border border-[#B6D7A8]" style={{ background: FILLED }} /> фото обрано повністю
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-[3px] border border-[#C9BEE0]" style={{ background: MISSING }} /> не вистачає фото
        </span>
        <span>Номери — кадри з камери. Натисніть на клітинку, щоб змінити; на ім'я — щоб відкрити картку.</span>
        <button
          type="button"
          onClick={exportCsv}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-purple-pale"
        >
          <Download className="h-3.5 w-3.5" /> Завантажити для Excel
        </button>
      </div>

      <DualScroll>
        <table className={tableClass}>
          {header(false)}
          <tbody>{kids.map((s, i) => row(s, i))}</tbody>
          <tfoot>
            <tr>
              <th scope="row" className="border-r border-[#DADDE3] bg-[#FCE5CD] px-2 py-1.5 text-right">Σ</th>
              <td className="border-r border-[#DADDE3] bg-[#FCE5CD]" />
              <td className="border-r border-[#DADDE3] bg-[#FCE5CD] px-2 text-right font-extrabold">{sumDeposit ? fmt(sumDeposit) : ""}</td>
              <td className="border-r border-[#DADDE3] bg-[#FCE5CD] px-2 text-right font-extrabold">{sumExtra ? fmt(sumExtra) : ""}</td>
              <td className="sticky left-0 z-[5] border-r border-[#DADDE3] bg-[#FCE5CD] px-2 font-semibold text-ink-soft">Разом: {kids.length}</td>
              {[...photoSlots, ...textCols].map((c) => (
                <td key={"id" in c ? c.id : c.key} className="border-r border-[#DADDE3] bg-[#FCE5CD]" />
              ))}
            </tr>
          </tfoot>
        </table>
      </DualScroll>

      {staff.length > 0 && (
        <div className="mt-4">
          <DualScroll>
            <table className={tableClass}>
              {header(true)}
              <tbody>{staff.map((s, i) => row(s, i))}</tbody>
            </table>
          </DualScroll>
        </div>
      )}
      {kids.length === 0 && staff.length === 0 && <p className="mt-3 text-sm text-ink-soft">У класі ще немає учнів.</p>}
    </div>
  );
}
