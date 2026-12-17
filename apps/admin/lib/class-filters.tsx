/**
 * Фільтр класів за типом — спільний для «Класи та групи» і дашборду:
 * садочки та класи за номером з початку назви («4-А», «9 клас», «11-Б»).
 * Вибраний фільтр живе в адресі сторінки (?type=kg), тож його можна зберегти закладкою.
 */
export const CLASS_FILTERS = [
  { key: "", label: "Усі" },
  { key: "kg", label: "Садочки" },
  { key: "4", label: "4-ті класи" },
  { key: "9", label: "9-ті класи" },
  { key: "11", label: "11-ті класи" },
] as const;

export function parseClassFilter(value: string | undefined) {
  return CLASS_FILTERS.some((f) => f.key === value) ? value! : "";
}

function grade(name: string) {
  return Number(/^\s*(\d+)/.exec(name ?? "")?.[1]) || null;
}

export function matchesClassFilter(c: { kind?: string | null; name: string }, filter: string) {
  if (!filter) return true;
  if (filter === "kg") return c.kind === "kindergarten";
  return c.kind !== "kindergarten" && grade(c.name) === Number(filter);
}

/** Кнопки фільтра; hrefFor(key) — адреса сторінки з цим фільтром, countFor — скільки класів. */
export function ClassFilterChips({
  current,
  hrefFor,
  countFor,
}: {
  current: string;
  hrefFor: (key: string) => string;
  countFor: (key: string) => number;
}) {
  return (
    <>
      {CLASS_FILTERS.map((f) => (
        <a
          key={f.key}
          href={hrefFor(f.key)}
          aria-current={current === f.key ? "true" : undefined}
          className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${
            current === f.key
              ? "border-purple bg-purple-pale text-purple-deep"
              : "border-line bg-card text-ink-soft hover:border-purple-soft"
          }`}
        >
          {f.label} <span className="font-normal opacity-70">{countFor(f.key)}</span>
        </a>
      ))}
    </>
  );
}
