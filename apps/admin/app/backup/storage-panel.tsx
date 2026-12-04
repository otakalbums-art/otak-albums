"use client";

import { useEffect, useState } from "react";
import { Card } from "@otak/ui";
import { AlertTriangle, CheckCircle2, Clock, HardDrive, Loader2, RefreshCw } from "lucide-react";

type Status = {
  totals: { b2: number; waiting: number; fresh: number; all: number; rawInSupabase: number };
  classes: { name: string; b2: number; waiting: number; fresh: number }[];
  pendingDeletes: number;
  lastRun: {
    startedAt: string;
    finishedAt: string;
    moved: number;
    bytesMoved: number;
    failed: number;
    failures: string[];
    cleaned: number;
    stoppedByDeadline: boolean;
  } | null;
  bucket: { objects: number; bytes: number } | null;
  bucketLive: boolean;
};

function fmt(bytes: number) {
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(2)} ТБ`;
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} ГБ`;
  return `${Math.round(bytes / 1e6)} МБ`;
}
const kyiv = (iso: string) => new Date(iso).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" });

/**
 * Розділ «Сховище»: чи все перенеслось у Backblaze B2. Дані — /api/storage/status
 * (лічильники з бази + підсумок нічної задачі scripts/move-to-b2.mjs).
 */
export function StoragePanel() {
  const [data, setData] = useState<Status | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(live = false) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/storage/status${live ? "?live=1" : ""}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Не вдалося отримати дані");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Помилка");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);

  if (!data) {
    return (
      <Card menu={false}>
        {error ? <p className="text-sm text-warn">{error}</p> : <p className="text-sm text-ink-soft">Завантажуємо…</p>}
      </Card>
    );
  }

  const { totals, lastRun } = data;
  const pct = totals.all ? Math.round((totals.b2 / totals.all) * 100) : 0;
  const allMoved = totals.waiting === 0;

  return (
    <div className="flex flex-col gap-4">
      <Card title="Перенесення оригіналів у Backblaze B2" menu={false}>
        <div
          className={`mb-3 flex items-start gap-2 rounded-[10px] p-3 text-[13px] ${
            allMoved ? "bg-[#E7F7EE] text-ok" : "bg-purple-pale text-purple-deep"
          }`}
        >
          {allMoved ? <CheckCircle2 className="mt-px h-4 w-4 flex-shrink-0" /> : <Clock className="mt-px h-4 w-4 flex-shrink-0" />}
          <span>
            {allMoved ? (
              <b>Усе перенесено.</b>
            ) : (
              <>
                <b>Чекають перенесення: {totals.waiting.toLocaleString("uk-UA")}</b> — нічна задача перенесе їх о 00:00.
              </>
            )}
            {totals.fresh > 0 && ` Щойно отримані (${totals.fresh}) лишаються в Supabase до ночі — так задумано.`}
          </span>
        </div>

        {totals.rawInSupabase > 0 && (
          <div className="mb-3 flex items-start gap-2 rounded-[10px] bg-[#FFF4E5] p-3 text-[12.5px] text-[#8A5A00]">
            <AlertTriangle className="mt-px h-4 w-4 flex-shrink-0" />
            <span>
              У Supabase ще лежать <b>{totals.rawInSupabase.toLocaleString("uk-UA")} старих RAW</b> (завантажені до
              переходу на хмару). Нові RAW одразу йдуть у Backblaze.
            </span>
          </div>
        )}

        <div className="mb-1 flex justify-between text-[13px]">
          <span>
            У Backblaze: <b>{totals.b2.toLocaleString("uk-UA")}</b> з {totals.all.toLocaleString("uk-UA")} оригіналів
          </span>
          <b className="text-purple-deep">{pct}%</b>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-purple-pale">
          <div className="h-full bg-purple transition-all" style={{ width: `${pct}%` }} />
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[420px] text-[13px]">
            <thead>
              <tr className="border-b-[1.5px] border-line text-left text-[11px] font-bold text-ink-soft">
                <th className="py-2 pr-3">Клас / група</th>
                <th className="py-2 pr-3 text-right">У Backblaze</th>
                <th className="py-2 pr-3 text-right">Чекають</th>
                <th className="py-2 text-right">Щойно отримані</th>
              </tr>
            </thead>
            <tbody>
              {data.classes.map((c) => (
                <tr key={c.name} className="border-b border-line">
                  <td className="py-2 pr-3 font-semibold">{c.name}</td>
                  <td className="py-2 pr-3 text-right">{c.b2.toLocaleString("uk-UA")}</td>
                  <td className={`py-2 pr-3 text-right ${c.waiting ? "font-bold text-purple-deep" : "text-ink-soft"}`}>
                    {c.waiting ? c.waiting.toLocaleString("uk-UA") : "—"}
                  </td>
                  <td className="py-2 text-right text-ink-soft">{c.fresh || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-ink-soft">
          Рахуються оригінали: JPEG (вдень у Supabase, уночі — у хмару) і RAW (одразу в хмару). Мініатюри для галерей завжди лишаються в Supabase — так галереї швидші.
          {data.pendingDeletes > 0 && ` Видалених фото, чиї копії приберуться з Backblaze цієї ночі: ${data.pendingDeletes}.`}
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Остання нічна задача" menu={false}>
          {lastRun ? (
            <div className="flex flex-col gap-1.5 text-[13px]">
              <div>
                {kyiv(lastRun.startedAt)} → {kyiv(lastRun.finishedAt)}
              </div>
              <div>
                Перенесено: <b>{lastRun.moved.toLocaleString("uk-UA")}</b> файлів, {fmt(lastRun.bytesMoved)}
              </div>
              {lastRun.cleaned > 0 && <div>Прибрано з Backblaze видалених: {lastRun.cleaned}</div>}
              {lastRun.stoppedByDeadline && (
                <div className="flex items-center gap-1 text-[#A05A00]">
                  <Clock className="h-3.5 w-3.5" /> Зупинено о 08:45 (запобіжник перед зйомкою) — решта наступної ночі
                </div>
              )}
              {lastRun.failed > 0 ? (
                <details className="text-warn">
                  <summary className="flex cursor-pointer items-center gap-1 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" /> Помилок: {lastRun.failed}
                  </summary>
                  <ul className="ml-4 mt-1 list-disc text-[12px] text-ink-soft">
                    {lastRun.failures.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </details>
              ) : (
                <div className="flex items-center gap-1 text-ok">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Без помилок
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-ink-soft">Нічна задача ще не запускалась — перший запуск сьогодні о 00:00.</p>
          )}
          <p className="mt-2 text-[11px] text-ink-soft">Запуск щодня о 00:00 за Києвом, до кінця (запобіжник — 08:45).</p>
        </Card>

        <Card title="Кошик Backblaze" menu={false}>
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-pale text-purple">
              <HardDrive className="h-5 w-5" />
            </span>
            <div>
              <div className="text-[22px] font-extrabold text-purple-deep">{data.bucket ? fmt(data.bucket.bytes) : "—"}</div>
              <div className="text-[12px] text-ink-soft">
                {data.bucket ? `${data.bucket.objects.toLocaleString("uk-UA")} файлів` : "ще не пораховано"}
                {data.bucket && !data.bucketLive && lastRun && ` · станом на ${kyiv(lastRun.finishedAt)}`}
                {data.bucketLive && " · пораховано щойно"}
              </div>
            </div>
          </div>
          <button
            onClick={() => load(true)}
            disabled={loading}
            className="mt-3 inline-flex items-center gap-1.5 rounded-[9px] border-[1.5px] border-line bg-card px-3 py-1.5 text-[12px] font-bold text-ink hover:border-purple-soft disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Оновити зараз
          </button>
          <p className="mt-2 text-[11px] text-ink-soft">
            Кошик приватний і зашифрований; файли відкриваються лише за тимчасовими посиланнями з платформи.
          </p>
        </Card>
      </div>
      {error && <p className="text-sm text-warn">{error}</p>}
    </div>
  );
}
