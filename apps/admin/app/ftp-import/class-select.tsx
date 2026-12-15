"use client";

import { useMemo, useState } from "react";
import { Baby, CalendarDays, ChevronDown, School, Search } from "lucide-react";

export type ClassOption = {
  id: string;
  name: string;
  schoolName: string;
  kind: "school" | "kindergarten";
  /** Дата зйомки «2026-12-15» або null. */
  shootDate: string | null;
};

type KindFilter = "all" | "kindergarten" | "school";

/** Сьогоднішня дата за Києвом — «2026-12-15». */
function kyivToday() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" });
}

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("uk-UA", { day: "numeric", month: "short" });
}

/**
 * Вибір класу для камер: обраний клас — одним рядком; «Змінити» відкриває
 * пошук і фільтри (зйомка сьогодні, садочки/школи, заклад). Список має
 * обмежену висоту й прокручується, тож сторінка не росте, хоч класів і сотня.
 */
export function ClassSelect({
  classes,
  selectedId,
  onSelect,
}: {
  classes: ClassOption[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const [school, setSchool] = useState("");
  const today = kyivToday();
  const [todayOnly, setTodayOnly] = useState(false);

  const selected = classes.find((c) => c.id === selectedId);
  const schools = useMemo(
    () =>
      [...new Set(classes.filter((c) => kind === "all" || c.kind === kind).map((c) => c.schoolName).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "uk", { numeric: true })
      ),
    [classes, kind]
  );
  const todayCount = classes.filter((c) => c.shootDate === today).length;

  const q = query.trim().toLocaleLowerCase("uk-UA");
  const visible = classes.filter(
    (c) =>
      (kind === "all" || c.kind === kind) &&
      (!school || c.schoolName === school) &&
      (!todayOnly || c.shootDate === today) &&
      (!q || `${c.schoolName} ${c.name}`.toLocaleLowerCase("uk-UA").includes(q))
  );

  const chip = (active: boolean) =>
    `inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-semibold ${
      active ? "border-purple bg-purple-pale text-purple-deep" : "border-line bg-card text-ink-soft hover:border-purple-soft"
    }`;

  function pick(id: string) {
    onSelect(id);
    setOpen(false);
  }

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-[10px] border-[1.5px] border-purple bg-purple-pale px-3.5 py-2.5 text-left"
      >
        {selected?.kind === "kindergarten" ? (
          <Baby className="h-4 w-4 flex-shrink-0 text-purple" />
        ) : (
          <School className="h-4 w-4 flex-shrink-0 text-purple" />
        )}
        <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-purple-deep">
          {selected ? (
            <>
              <span className="font-normal text-ink-soft">{selected.schoolName}</span> {selected.name}
            </>
          ) : (
            "Клас не обрано"
          )}
        </span>
        {selected?.shootDate === today && (
          <span className="hidden rounded-full bg-[#E7F7EE] px-2 py-0.5 text-[11px] font-bold text-ok sm:inline">зйомка сьогодні</span>
        )}
        <span className="inline-flex flex-shrink-0 items-center gap-1 text-[12px] font-bold text-purple">
          {open ? "Згорнути" : "Змінити"}
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open && (
        <div className="mt-3 flex flex-col gap-2.5">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Пошук: заклад або клас, напр. «9-В» чи «16 садок»"
              className="w-full rounded-[9px] border border-line bg-page py-2 pl-9 pr-3 text-[16px] outline-none focus:border-purple focus:bg-white sm:text-[13px]"
            />
          </label>

          <div className="flex flex-wrap items-center gap-1.5">
            <button onClick={() => setTodayOnly((v) => !v)} className={chip(todayOnly)} aria-pressed={todayOnly}>
              <CalendarDays className="h-3.5 w-3.5" /> Зйомка сьогодні ({todayCount})
            </button>
            <span className="mx-1 h-4 w-px bg-line" />
            {(
              [
                ["all", "Усі"],
                ["kindergarten", "Садочки"],
                ["school", "Школи"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  setKind(key);
                  setSchool("");
                }}
                className={chip(kind === key)}
                aria-pressed={kind === key}
              >
                {label}
              </button>
            ))}
            <select
              value={school}
              onChange={(e) => setSchool(e.target.value)}
              aria-label="Заклад"
              className="rounded-full border border-line bg-card px-3 py-1 text-[12px] font-semibold text-ink outline-none focus:border-purple"
            >
              <option value="">Усі заклади</option>
              {schools.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-[260px] overflow-y-auto rounded-[10px] border border-line">
            {visible.length === 0 ? (
              <p className="p-3 text-[13px] text-ink-soft">Нічого не знайдено — змініть пошук чи фільтри.</p>
            ) : (
              visible.map((c) => (
                <button
                  key={c.id}
                  onClick={() => pick(c.id)}
                  className={`flex w-full items-center gap-2 border-b border-line px-3 py-2 text-left text-[13px] last:border-b-0 ${
                    c.id === selectedId ? "bg-purple-pale font-bold text-purple-deep" : "hover:bg-page"
                  }`}
                >
                  {c.kind === "kindergarten" ? (
                    <Baby className="h-3.5 w-3.5 flex-shrink-0 text-ink-soft" />
                  ) : (
                    <School className="h-3.5 w-3.5 flex-shrink-0 text-ink-soft" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    <span className="text-ink-soft">{c.schoolName}</span> <b>{c.name}</b>
                  </span>
                  {c.shootDate && (
                    <span
                      className={`flex-shrink-0 text-[11px] ${c.shootDate === today ? "font-bold text-ok" : "text-ink-soft"}`}
                    >
                      {c.shootDate === today ? "сьогодні" : formatDate(c.shootDate)}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
          <p className="text-[11px] text-ink-soft">
            Показано {visible.length} з {classes.length}
          </p>
        </div>
      )}
    </div>
  );
}
