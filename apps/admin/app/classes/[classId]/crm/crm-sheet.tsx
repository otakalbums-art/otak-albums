"use client";

import { useEffect, useRef, useState } from "react";
import { frameNumber } from "@otak/supabase/album-variants";
import { formatPhone, groupForTime, normalizePhone, type Question, type TimeGroup } from "@otak/supabase/cabinet";
import { DualScroll } from "@otak/ui";
import { Check, Copy, Download, Eye, EyeOff } from "lucide-react";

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
  phone?: string | null;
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
  inputMode?: "numeric" | "text" | "tel";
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

type ColKind = "num" | "time" | "deposit" | "extra" | "name" | "phone" | "photo" | "text";
type Col = { key: string; label: string; kind: ColKind; head: string; cell: string; slotId?: string; width: number };

/** "#RRGGBB" -> "FFRRGGBB" для Excel. */
const argb = (hex: string) => "FF" + hex.replace("#", "").toUpperCase();

export function CrmSheet({
  hiddenColumns,
  onHiddenChange,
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
  phoneRequired = false,
}: {
  hiddenColumns: string[];
  onHiddenChange: (next: string[]) => void;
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
  /** Увімкнена «Безпека» — порожні номери підсвічуються. */
  phoneRequired?: boolean;
}) {
  // Приховані колонки — у базі для кожного класу (classes.crm_hidden_columns, 0032), спільні для всіх адмінів.
  const hidden = new Set(hiddenColumns);
  const [exporting, setExporting] = useState(false);
  const setHiddenSaved = (next: Set<string>) => onHiddenChange([...next]);

  const photoSlots = slots.filter((s) => s.kind === "photo");
  const textSlots = slots.filter((s) => s.kind === "text");
  // Порядок колонок як у таблиці фотографа: фото, далі тексти й анкета.
  const textList = [
    ...textSlots.map((s) => ({ key: `slot:${s.id}`, label: s.label })),
    ...questions.map((q) => ({ key: `q:${q.key}`, label: q.label })),
  ];
  const cols: Col[] = [
    { key: "num", label: "№", kind: "num", head: "#EFE4F4", cell: "#F4F5F7", width: 5 },
    { key: "time", label: "Час", kind: "time", head: "#EFE4F4", cell: "#FFFFFF", width: 7 },
    { key: "deposit", label: "Завдаток", kind: "deposit", head: "#EFE4F4", cell: "#F3F8F0", width: 10 },
    { key: "extra", label: "Доплата", kind: "extra", head: "#EFE4F4", cell: "#F3F8F0", width: 10 },
    { key: "name", label: "Прізвище та ім'я", kind: "name", head: "#93C47D", cell: "#B6D7A8", width: 26 },
    { key: "phone", label: "Номер телефону", kind: "phone", head: "#EFE4F4", cell: "#FFFFFF", width: 18 },
    ...photoSlots.map((s, i) => ({
      key: `photo:${s.id}`,
      label: s.label,
      kind: "photo" as const,
      head: PHOTO_HEAD[i % PHOTO_HEAD.length],
      cell: FILLED,
      slotId: s.id,
      width: 30,
    })),
    ...textList.map((c, i) => ({
      key: c.key,
      label: c.label,
      kind: "text" as const,
      head: TEXT_TINTS[i % TEXT_TINTS.length][0],
      cell: TEXT_TINTS[i % TEXT_TINTS.length][1],
      width: 28,
    })),
  ];
  const visible = cols.filter((c) => !hidden.has(c.key));
  const hiddenCols = cols.filter((c) => hidden.has(c.key));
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
  const savePhone = (s: SheetStudent) => (next: string) => {
    if (next.trim() && !normalizePhone(next)) return Promise.resolve("Номер у форматі 067 123 45 67");
    return onPatch(s.id, { phone: next.trim() });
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
  const photoState = (s: SheetStudent, slotId: string) => {
    const v = s.values[slotId];
    const have = v?.kind === "photo" ? v.photos.length : 0;
    const need = countFor(s, slotId);
    return { have, need, bg: need === 0 ? "#F4F5F7" : have >= need ? FILLED : MISSING };
  };
  const nameOf = (s: SheetStudent) => `${s.last_name} ${s.first_name}`;

  /** Значення клітинки для Excel (як видно в таблиці). */
  function exportValue(c: Col, s: SheetStudent, i: number): string | number {
    switch (c.kind) {
      case "num":
        return s.is_staff ? "" : i + 1;
      case "time":
        return s.shoot_time ?? "";
      case "deposit":
        return s.deposit_amount ?? "";
      case "extra":
        return s.extra_payment_amount ?? "";
      case "phone":
        return formatPhone(s.phone);
      case "name":
        return s.staff_role ? `${nameOf(s)} · ${s.staff_role}` : nameOf(s);
      case "photo":
        return photoText(s, c.slotId!);
      default:
        return textValue(s, c.key);
    }
  }

  /** Кольоровий .xlsx — ті самі колонки (лише видимі), кольори й підсумки, що на екрані. */
  async function exportXlsx() {
    setExporting(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("CRM", { views: [{ state: "frozen", ySplit: 1 }] });
      ws.columns = visible.map((c) => ({ width: c.width }));
      const border = { style: "thin" as const, color: { argb: "FFC9CCD3" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const paint = (cell: any, hex: string) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(hex) } };
        cell.border = { top: border, left: border, bottom: border, right: border };
        cell.alignment = { vertical: "middle", wrapText: false };
      };
      const headerRow = (label?: string) => {
        const r = ws.addRow(visible.map((c) => (c.kind === "name" && label ? label : c.label)));
        r.font = { bold: true };
        r.eachCell((cell, n) => paint(cell, visible[n - 1].head));
      };
      const dataRow = (s: SheetStudent, i: number) => {
        const r = ws.addRow(visible.map((c) => exportValue(c, s, i)));
        r.eachCell({ includeEmpty: true }, (cell, n) => {
          const c = visible[n - 1];
          paint(cell, c.kind === "photo" ? photoState(s, c.slotId!).bg : c.cell);
          if (c.kind === "name") cell.font = { bold: true };
          if (c.kind === "photo" || c.kind === "deposit" || c.kind === "extra" || c.kind === "num")
            cell.alignment = { horizontal: "right", vertical: "middle" };
        });
      };
      headerRow();
      kids.forEach((s, i) => dataRow(s, i));
      const totals = ws.addRow(
        visible.map((c) =>
          c.kind === "num" ? "Σ" : c.kind === "deposit" ? sumDeposit : c.kind === "extra" ? sumExtra : c.kind === "name" ? `Разом: ${kids.length}` : ""
        )
      );
      totals.font = { bold: true };
      totals.eachCell({ includeEmpty: true }, (cell) => paint(cell, "#FCE5CD"));
      if (staff.length) {
        ws.addRow([]);
        headerRow("Персонал");
        staff.forEach((s, i) => dataRow(s, i));
      }
      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${title.replace(/[\\/:*?"<>|]+/g, " ")} — CRM.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } finally {
      setExporting(false);
    }
  }

  function header(staffTable: boolean) {
    const th = "group border-b border-r border-[#A9ADB6] px-2 py-1.5 text-left text-[12px] font-bold text-ink whitespace-nowrap";
    const size: Record<ColKind, string> = {
      num: "w-10",
      time: "w-14",
      deposit: "w-20",
      extra: "w-20",
      phone: "min-w-[140px]",
      name: "sticky left-0 z-10 min-w-[190px] shadow-[6px_0_8px_-6px_rgba(0,0,0,0.25)]",
      photo: "min-w-[120px]",
      text: "min-w-[130px] max-w-[240px]",
    };
    return (
      <thead>
        <tr>
          {visible.map((c) => (
            <th key={c.key} scope="col" className={`${th} ${size[c.kind]}`} style={{ background: c.head }}>
              <div className="flex items-center gap-1">
                <span className={`flex-1 truncate ${c.kind === "num" ? "text-right" : ""}`}>
                  {c.kind === "num" && staffTable ? "" : c.kind === "name" && staffTable ? "Персонал" : c.label}
                </span>
                <button
                  type="button"
                  onClick={() => setHiddenSaved(new Set([...hidden, c.key]))}
                  aria-label={`Приховати колонку «${c.label}»`}
                  title="Приховати колонку"
                  className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-ink/40 opacity-60 hover:bg-white/60 hover:text-ink group-hover:opacity-100"
                >
                  <EyeOff className="h-3 w-3" />
                </button>
              </div>
            </th>
          ))}
        </tr>
      </thead>
    );
  }

  function cell(c: Col, s: SheetStudent, i: number) {
    switch (c.kind) {
      case "num": {
        const g = groupForTime(timeGroups, s.shoot_time);
        return (
          <th
            key={c.key}
            scope="row"
            className={`${cellBase} bg-page text-right text-[12px] font-semibold text-ink-soft`}
            style={g ? { boxShadow: `inset 4px 0 0 ${g.color}` } : undefined}
            title={g ? `Група: ${g.name}` : undefined}
          >
            {s.is_staff ? "" : i + 1}
          </th>
        );
      }
      case "time":
        return <EditCell key={c.key} value={s.shoot_time ?? ""} onSave={saveTime(s)} className="text-ink-soft" placeholder="—" />;
      case "deposit":
      case "extra":
        return (
          <EditCell
            key={c.key}
            value={money(c.kind === "deposit" ? s.deposit_amount : s.extra_payment_amount)}
            onSave={saveMoney(s, c.kind === "deposit" ? "depositAmount" : "extraPaymentAmount")}
            className="bg-[#F3F8F0]"
            align="right"
            inputMode="numeric"
          />
        );
      case "phone":
        return (
          <EditCell
            key={c.key}
            value={formatPhone(s.phone)}
            onSave={savePhone(s)}
            className={`whitespace-nowrap ${phoneRequired && !s.phone && !s.is_staff ? "bg-[#FCE4E4]" : ""}`}
            placeholder={phoneRequired && !s.is_staff ? "немає номера" : "—"}
            inputMode="tel"
          />
        );
      case "name":
        return (
          // Ім'я лишається видимим при прокрутці вправо.
          <td key={c.key} className={`${cellBase} sticky left-0 z-[5] bg-[#B6D7A8] shadow-[6px_0_8px_-6px_rgba(0,0,0,0.25)]`}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpenCard(s.id)}
                title="Відкрити картку учня"
                className="min-w-0 flex-1 truncate text-left font-bold text-ink hover:underline"
              >
                {nameOf(s)}
                {s.staff_role && <span className="ml-1 font-normal text-[#3F5A33]">· {s.staff_role}</span>}
              </button>
              <CopyName text={nameOf(s)} />
            </div>
          </td>
        );
      case "photo": {
        const { have, need, bg } = photoState(s, c.slotId!);
        const text = photoText(s, c.slotId!);
        return (
          <td
            key={c.key}
            onClick={() => onPickPhotos(s.id, c.slotId!)}
            title={need ? `${have} з ${need} — натисніть, щоб обрати фото` : "Для варіанта альбому цієї дитини місця немає"}
            className={`${cellBase} ${mono} cursor-pointer whitespace-nowrap text-right hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-purple`}
            style={{ background: bg }}
          >
            {text || <span className="text-ink-soft/60">{need ? `0/${need}` : "—"}</span>}
          </td>
        );
      }
      default:
        return (
          <EditCell
            key={c.key}
            value={textValue(s, c.key)}
            onSave={async (next) => {
              await saveText(s, c.key, next);
              return null;
            }}
            className="max-w-[240px]"
            style={{ background: c.cell }}
          />
        );
    }
  }

  const sumDeposit = kids.reduce((a, s) => a + (s.deposit_amount ?? 0), 0);
  const sumExtra = kids.reduce((a, s) => a + (s.extra_payment_amount ?? 0), 0);
  const tableClass = "w-max min-w-full border-separate border-spacing-0 overflow-clip rounded-lg border border-[#A9ADB6] bg-white text-[12.5px]";
  const foot = "border-r border-[#DADDE3] bg-[#FCE5CD] px-2 py-1.5";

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
          onClick={exportXlsx}
          disabled={exporting}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-purple-pale disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" /> {exporting ? "Готуємо файл…" : "Завантажити в Excel"}
        </button>
      </div>

      {hiddenCols.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[12px]">
          <span className="font-semibold text-ink-soft">Приховані колонки:</span>
          {hiddenCols.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                const next = new Set(hidden);
                next.delete(c.key);
                setHiddenSaved(next);
              }}
              title="Показати колонку знову"
              className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-2.5 py-1 font-semibold text-ink hover:bg-purple-pale"
            >
              <Eye className="h-3 w-3 text-purple" /> {c.label}
            </button>
          ))}
          <button type="button" onClick={() => setHiddenSaved(new Set())} className="px-1.5 py-1 font-semibold text-purple hover:underline">
            Показати всі
          </button>
        </div>
      )}

      <DualScroll>
        <table className={tableClass}>
          {header(false)}
          <tbody>
            {kids.map((s, i) => (
              <tr key={s.id}>{visible.map((c) => cell(c, s, i))}</tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              {visible.map((c) =>
                c.kind === "num" ? (
                  <th key={c.key} scope="row" className={`${foot} text-right`}>Σ</th>
                ) : c.kind === "deposit" || c.kind === "extra" ? (
                  <td key={c.key} className={`${foot} text-right font-extrabold`}>
                    {(c.kind === "deposit" ? sumDeposit : sumExtra) ? fmt(c.kind === "deposit" ? sumDeposit : sumExtra) : ""}
                  </td>
                ) : c.kind === "name" ? (
                  <td key={c.key} className={`${foot} sticky left-0 z-[5] font-semibold text-ink-soft`}>Разом: {kids.length}</td>
                ) : (
                  <td key={c.key} className={foot} />
                )
              )}
            </tr>
          </tfoot>
        </table>
      </DualScroll>

      {staff.length > 0 && (
        <div className="mt-4">
          <DualScroll>
            <table className={tableClass}>
              {header(true)}
              <tbody>
                {staff.map((s, i) => (
                  <tr key={s.id}>{visible.map((c) => cell(c, s, i))}</tr>
                ))}
              </tbody>
            </table>
          </DualScroll>
        </div>
      )}
      {kids.length === 0 && staff.length === 0 && <p className="mt-3 text-sm text-ink-soft">У класі ще немає учнів.</p>}
    </div>
  );
}
