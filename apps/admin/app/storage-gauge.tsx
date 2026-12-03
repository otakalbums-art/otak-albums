import { Card } from "@otak/ui";
import { HardDrive } from "lucide-react";
import { B2_PLAN_BYTES, B2_PRICE_PER_TB } from "@otak/supabase/b2";

export function formatBytes(bytes: number) {
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(2)} ТБ`;
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(bytes >= 1e11 ? 0 : 1)} ГБ`;
  return `${Math.round(bytes / 1e6)} МБ`;
}

/**
 * Шкала заповнення Backblaze B2 на дашборді: обсяг кошика відносно
 * запланованих 2 ТБ, орієнтовна ціна на місяць і скільки оригіналів уже
 * перенесено. Дані — з підсумку нічної задачі (або порахованого наживо).
 */
export function StorageGauge({
  bucket,
  asOf,
  movedFiles,
  totalFiles,
}: {
  bucket: { objects: number; bytes: number } | null;
  asOf: string | null;
  movedFiles: number;
  totalFiles: number;
}) {
  const used = bucket?.bytes ?? 0;
  const pct = Math.min(100, (used / B2_PLAN_BYTES) * 100);
  const cost = Math.max(0, used - 10e9) / 1e12 * B2_PRICE_PER_TB; // перші 10 ГБ безкоштовні
  const movedPct = totalFiles ? Math.round((movedFiles / totalFiles) * 100) : 0;
  const color = pct >= 90 ? "bg-warn" : pct >= 75 ? "bg-[#F2994A]" : "bg-purple";

  return (
    <a href="/backup" className="mb-4 block">
      <Card menu={false} className="transition-colors hover:border-purple-soft">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[13.5px] font-bold">
            <HardDrive className="h-4 w-4 text-purple" /> Сховище Backblaze B2
          </span>
          <span className="text-[13px]">
            <b className="text-purple-deep">{bucket ? formatBytes(used) : "—"}</b>
            <span className="text-ink-soft"> з {formatBytes(B2_PLAN_BYTES)}</span>
          </span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-purple-pale">
          <div className={`h-full ${color} transition-all`} style={{ width: `${Math.max(pct, used ? 0.5 : 0)}%` }} />
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-[11.5px] text-ink-soft">
          <span>
            Зайнято {pct < 1 && used ? "<1" : Math.round(pct)}% · ~${cost.toFixed(2)}/міс
            {bucket ? ` · ${bucket.objects.toLocaleString("uk-UA")} файлів` : ""}
          </span>
          <span>
            Перенесено оригіналів: <b className="text-ink">{movedFiles.toLocaleString("uk-UA")}</b> з{" "}
            {totalFiles.toLocaleString("uk-UA")} ({movedPct}%)
          </span>
        </div>
        {asOf && (
          <div className="mt-1 text-[10.5px] text-ink-soft">
            Обсяг станом на {new Date(asOf).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" })} · деталі — розділ
            «Сховище»
          </div>
        )}
      </Card>
    </a>
  );
}
