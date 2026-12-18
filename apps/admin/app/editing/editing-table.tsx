"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@otak/ui";
import { selectionLock } from "@otak/supabase/album-variants";
import { AlertTriangle, ArrowRight, Lock, LockOpen, RotateCcw, Undo2 } from "lucide-react";

type Student = { id: string; name: string; isStaff: boolean; confirmedAt: string | null; editUntil: string | null };
type Action = { action: "until" | "open" | "close" | "reset" | "unconfirm"; until?: string; hours?: number };

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Значення для <input type="datetime-local"> у часовому поясі браузера. */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function status(s: Student) {
  const { locksAt, locked } = selectionLock(s.confirmedAt, s.editUntil);
  if (s.editUntil) {
    return locked
      ? { text: `Закрито вручну · з ${fmt(locksAt!)}`, tone: "bg-purple-pale text-purple-deep" }
      : { text: `Відкрито вручну · до ${fmt(locksAt!)}`, tone: "bg-[#E7F7EE] text-ok" };
  }
  if (!s.confirmedAt) return { text: "Ще обирає · без обмежень", tone: "bg-page text-ink-soft" };
  return locked
    ? { text: "Передано в роботу · закрито", tone: "bg-purple-pale text-purple-deep" }
    : { text: `Підтверджено · зміни до ${fmt(locksAt!)}`, tone: "bg-[#FFF4D6] text-[#8A6D00]" };
}

export function EditingTable({
  classId,
  classTitle,
  classEditingEnabled,
  students,
}: {
  classId: string;
  classTitle: string;
  classEditingEnabled: boolean;
  students: Student[];
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [until, setUntil] = useState(() => toLocalInput(new Date(Date.now() + 24 * 3_600_000)));
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const allPicked = picked.size > 0 && picked.size === students.length;
  const target = picked.size ? `вибраних (${picked.size})` : `усього класу (${students.length})`;
  const lockedCount = useMemo(
    () => students.filter((s) => selectionLock(s.confirmedAt, s.editUntil).locked).length,
    [students]
  );

  async function run(a: Action, ids: string[] | null, key: string, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(key);
    setMessage(null);
    const res = await fetch("/api/editing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classId, studentIds: ids ?? undefined, ...a }),
    });
    const data = await res.json().catch(() => null);
    setBusy(null);
    if (!res.ok) {
      setMessage({ ok: false, text: data?.error ?? "Не вдалося зберегти" });
      return;
    }
    setMessage({ ok: true, text: `Збережено для ${data?.count ?? 0} уч.` });
    router.refresh();
  }

  const bulkIds = picked.size ? [...picked] : null;
  const untilIso = () => {
    const d = new Date(until);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  };

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const btn =
    "inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-purple-pale disabled:opacity-50";
  const mini =
    "inline-flex items-center gap-1 rounded-full border border-line px-2 py-1 text-[11px] font-semibold text-ink hover:bg-purple-pale disabled:opacity-50";

  return (
    <Card title={classTitle} menu={false}>
      {!classEditingEnabled && (
        <p className="mb-3 flex items-start gap-2 rounded-[10px] bg-[#FFF4D6] px-3 py-2 text-[12.5px] text-[#8A6D00]">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          У налаштуваннях цього класу редагування для батьків вимкнене повністю. Поки його не ввімкнути, батьки нічого не
          змінять, хоч би який термін тут стояв.
        </p>
      )}

      <div className="mb-4 rounded-[12px] border border-line p-3">
        <div className="mb-2 text-[12px] font-bold text-ink">
          Для {target}
          <span className="ml-2 font-normal text-ink-soft">
            {lockedCount} з {students.length} зараз не можуть редагувати
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={btn} disabled={!!busy} onClick={() => run({ action: "open", hours: 24 }, bulkIds, "bulk-open")}>
            <LockOpen className="h-3.5 w-3.5" /> Відкрити на 24 год
          </button>
          <span className="inline-flex items-center gap-1.5">
            <input
              type="datetime-local"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
              className="rounded-[9px] border border-line bg-page px-2 py-1 text-[12.5px] outline-none focus:border-purple"
            />
            <button
              className={btn}
              disabled={!!busy || !untilIso()}
              onClick={() => run({ action: "until", until: untilIso()! }, bulkIds, "bulk-until")}
            >
              Відкрито до цього часу
            </button>
          </span>
          <button
            className={btn}
            disabled={!!busy}
            onClick={() => run({ action: "close" }, bulkIds, "bulk-close", `Закрити редагування для ${target} просто зараз?`)}
          >
            <Lock className="h-3.5 w-3.5" /> Закрити зараз
          </button>
          <button
            className={btn}
            disabled={!!busy}
            onClick={() => run({ action: "reset" }, bulkIds, "bulk-reset")}
            title="Прибрати ручний термін: діє звичайне правило — 24 год після «Підтвердити вибір»"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Стандартно (24 год)
          </button>
        </div>
        {message && <p className={`mt-2 text-[12px] font-semibold ${message.ok ? "text-ok" : "text-warn"}`}>{message.text}</p>}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-ink-soft">
              <th className="w-8 py-2">
                <input
                  type="checkbox"
                  checked={allPicked}
                  onChange={() => setPicked(allPicked ? new Set() : new Set(students.map((s) => s.id)))}
                  aria-label="Вибрати всіх"
                />
              </th>
              <th className="py-2">Учень</th>
              <th className="py-2">Стан</th>
              <th className="py-2 text-right">Дії</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s) => {
              const st = status(s);
              return (
                <tr key={s.id} className="border-b border-line last:border-0">
                  <td className="py-2">
                    <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} aria-label={s.name} />
                  </td>
                  <td className="py-2 pr-3 font-semibold">
                    {s.name}
                    {s.isStaff && <span className="ml-1.5 text-[11px] font-normal text-ink-soft">персонал</span>}
                  </td>
                  <td className="py-2 pr-3">
                    <span className={`inline-block rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${st.tone}`}>{st.text}</span>
                  </td>
                  <td className="py-2">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button className={mini} disabled={!!busy} onClick={() => run({ action: "open", hours: 24 }, [s.id], s.id)}>
                        <LockOpen className="h-3 w-3" /> +24 год
                      </button>
                      <button
                        className={mini}
                        disabled={!!busy || !untilIso()}
                        title="Відкрито до часу, вибраного вгорі"
                        onClick={() => run({ action: "until", until: untilIso()! }, [s.id], s.id)}
                      >
                        До {until ? fmt(new Date(until).toISOString()).slice(0, 5) : "…"}
                      </button>
                      <button className={mini} disabled={!!busy} onClick={() => run({ action: "close" }, [s.id], s.id)}>
                        <Lock className="h-3 w-3" /> Закрити
                      </button>
                      {s.editUntil && (
                        <button className={mini} disabled={!!busy} onClick={() => run({ action: "reset" }, [s.id], s.id)}>
                          <RotateCcw className="h-3 w-3" /> Стандартно
                        </button>
                      )}
                      {s.confirmedAt && (
                        <button
                          className={mini}
                          disabled={!!busy}
                          onClick={() =>
                            run(
                              { action: "unconfirm" },
                              [s.id],
                              s.id,
                              `Зняти підтвердження вибору для «${s.name}»?\n\nБатьки знову зможуть змінювати фото й анкету і мають підтвердити вибір ще раз.`
                            )
                          }
                        >
                          <Undo2 className="h-3 w-3" /> Зняти підтвердження
                        </button>
                      )}
                      <a href={`/classes/${classId}/crm?student=${s.id}`} className={`${mini} bg-purple-pale text-purple-deep`}>
                        Виправити в CRM <ArrowRight className="h-3 w-3" />
                      </a>
                    </div>
                  </td>
                </tr>
              );
            })}
            {students.length === 0 && (
              <tr>
                <td colSpan={4} className="py-4 text-center text-ink-soft">
                  У класі ще немає учнів.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
