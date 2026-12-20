import { classTitle } from "@otak/supabase/cabinet";
import { Card, Donut, StatusChip } from "@otak/ui";
import { createSupabaseServerClient } from "@otak/supabase/server";
import { ftpStatus } from "@/lib/ftp-process-manager";
import { createSupabaseServiceRoleClient } from "@otak/supabase/server";
import { loadPhotoCategories } from "@otak/supabase/photo-categories";
import { b2BucketStats, readB2RunStatus } from "@otak/supabase/b2";
import { StorageGauge } from "./storage-gauge";
import { ArrowRight, Mail, Radio } from "lucide-react";
import { ClassFilterChips, matchesClassFilter, parseClassFilter } from "@/lib/class-filters";
import { ConfirmedAsPaidToggle } from "./confirmed-as-paid-toggle";
import { HideableBlock } from "./hidden-blocks";

const PALETTE = ["#460464", "#8C57A8", "#C6A3D6", "#1FAA59", "#E14F4F", "#8A8E98"];


const ORDER_STATUS_LABEL: Record<string, string> = {
  not_ordered: "Не замовили",
  ordered: "Замовили",
  partially_paid: "Частково оплатили",
  paid: "Оплатили повністю",
  free: "Безкоштовно",
};
const ORDER_STATUS_STYLE: Record<string, string> = {
  not_ordered: "bg-line text-ink-soft",
  ordered: "bg-[#FFF4D6] text-[#8A6D00]",
  partially_paid: "bg-[#FFE8D1] text-[#A05A00]",
  paid: "bg-[#E7F7EE] text-ok",
  free: "bg-[#DCEEFF] text-[#0A5FA8]",
};

/**
 * Дашборд: прогрес відбору фото по класах (у % і в кількості учнів, лише
 * реальні учні — персонал/is_staff рахується окремо), розподіл фото за
 * категоріями, розподіл класів за типами альбомів, фінанси + розподіл
 * оплат по статусах, і оперативний стан системи (прийом з камер, посилання
 * для мам) — щоб не заходити в окремі вкладки лише перевірити.
 *
 * "studentsDone" — учень із заповненим students.selection_confirmed_at,
 * тобто явно натиснув "Підтвердити відбір" на /album
 * (apps/client/app/api/album-slots/confirm/route.ts) — заміна старого
 * плаского album_selections, який більше нічим не наповнюється
 * (supabase/migrations/0007_album_selection_confirm.sql).
 */
export default async function DashboardPage({ searchParams }: { searchParams: { type?: string } }) {
  const supabase = createSupabaseServerClient();
  // Фільтр за типом класів (садочки, 4-ті, 9-ті, 11-ті) — для цифр, фінансів, прогресу й діаграм.
  const filter = parseClassFilter(searchParams.type);

  const { data: classes } = await supabase
    .from("classes")
    .select("id, name, kind, schools(name), album_types(name), students(id, is_staff, selection_confirmed_at)")
    .neq("status", "archived") // архівні класи не входять у цифри дашборду
    .order("name");
  const allClasses = classes ?? [];
  const shownClasses = allClasses.filter((c: any) => matchesClassFilter(c, filter));
  const shownIds = new Set(shownClasses.map((c: any) => c.id as string));

  const classProgress = shownClasses.map((c: any) => {
    const realStudents = (c.students ?? []).filter((s: any) => !s.is_staff);
    const studentsTotal = realStudents.length;
    const studentsDone = realStudents.filter((s: any) => s.selection_confirmed_at).length;
    const staffTotal = (c.students ?? []).length - studentsTotal;
    return {
      id: c.id as string,
      name: classTitle(c.schools?.name, c.name),
      albumType: c.album_types?.name ?? "Без типу",
      studentsTotal,
      studentsDone,
      staffTotal,
      percent: studentsTotal ? Math.round((studentsDone / studentsTotal) * 100) : 0,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "uk", { numeric: true }));

  const totalStudents = classProgress.reduce((s, c) => s + c.studentsTotal, 0);
  const totalStaff = classProgress.reduce((s, c) => s + c.staffTotal, 0);
  const totalDone = classProgress.reduce((s, c) => s + c.studentsDone, 0);
  const avgPercent = totalStudents ? Math.round((totalDone / totalStudents) * 100) : 0;

  // Фінанси: ціна — за екземпляр (на учня), персонал (is_staff) альбом не купує.
  const { data: financeStudents } = await supabase
    .from("students")
    .select("order_status, order_amount, selection_confirmed_at, class_id, classes(price_surcharge, album_types(price, cost_price))")
    .eq("is_staff", false);
  const { data: financeSettings } = await supabase
    .from("global_settings")
    .select("finance_confirmed_as_paid")
    .maybeSingle();
  // Перемикач «Завершили відбір = оплачено» (0030): лише для підрахунку тут,
  // статус оплати учня в CRM не змінюється.
  const confirmedAsPaid = !!financeSettings?.finance_confirmed_as_paid;
  const shownFinance = (financeStudents ?? [])
    .filter((s: any) => shownIds.has(s.class_id))
    .map((s: any) =>
      confirmedAsPaid && s.selection_confirmed_at && s.order_status !== "paid" && s.order_status !== "free"
        ? { ...s, order_status: "paid" }
        : s
    );

  let potentialRevenue = 0;
  let paidRevenue = 0;
  let paidCost = 0;
  const orderCounts: Record<string, number> = { not_ordered: 0, ordered: 0, partially_paid: 0, paid: 0, free: 0 };
  for (const s of shownFinance) {
    const albumType = (s as any).classes?.album_types;
    orderCounts[s.order_status] = (orderCounts[s.order_status] ?? 0) + 1;
    // "Безкоштовно" — свідомо видано без оплати, повністю поза фінансовою
    // статистикою (ні в потенційний дохід, ні в оплачено/собівартість).
    if (s.order_status === "free") continue;
    // Ціна для класу = ціна типу альбому + надбавка класу (0029).
    const classPrice = albumType?.price != null ? albumType.price + ((s as any).classes?.price_surcharge ?? 0) : 0;
    potentialRevenue += classPrice;
    if (s.order_status === "paid") {
      paidRevenue += s.order_amount ?? classPrice;
      paidCost += albumType?.cost_price ?? 0;
    }
  }
  const profit = paidRevenue - paidCost;

  // Лічильники через count, а не вибірку рядків (вибірка обрізалась би на 1000).
  const photoCategories = await loadPhotoCategories(createSupabaseServiceRoleClient());
  const CATEGORY_LABELS = Object.fromEntries(photoCategories.map((c) => [c.key, c.label]));
  const counted = await Promise.all(
    photoCategories.map((c) =>
      supabase
        .from("photos")
        .select("id", { count: "exact", head: true })
        .eq("category", c.key)
        .in("class_id", shownIds.size ? [...shownIds] : ["00000000-0000-0000-0000-000000000000"])
        .then((r) => [c.key, r.count ?? 0] as const)
    )
  );
  const categoryCounts: Record<string, number> = Object.fromEntries(counted.filter(([, n]) => n > 0));
  const totalPhotos = counted.reduce((sum, [, n]) => sum + n, 0);
  const categorySegments = Object.entries(categoryCounts).map(([key, value], i) => ({
    label: CATEGORY_LABELS[key] ?? key,
    value: value as number,
    color: PALETTE[i % PALETTE.length],
  }));

  const albumTypeCounts = classProgress.reduce((acc: Record<string, number>, c) => {
    acc[c.albumType] = (acc[c.albumType] ?? 0) + 1;
    return acc;
  }, {});
  const albumTypeSegments = Object.entries(albumTypeCounts).map(([label, value], i) => ({
    label,
    value: value as number,
    color: PALETTE[i % PALETTE.length],
  }));

  // Оперативний стан — щоб не заходити в "Прийом з камер"/"Для мам" лише перевірити.
  const ftp = await ftpStatus();
  const { data: globalSettings } = await supabase
    .from("global_settings")
    .select("mom_links_globally_disabled")
    .single();
  const momLinksActive = !globalSettings?.mom_links_globally_disabled;

  // Backblaze B2: обсяг — з підсумку нічної задачі (без нього — наживо), прогрес перенесення — з бази.
  const storageService = createSupabaseServiceRoleClient();
  const [lastRun, { count: movedFiles }, { count: totalFiles }] = await Promise.all([
    readB2RunStatus(storageService).catch(() => null),
    storageService.from("photos").select("id", { count: "exact", head: true }).eq("storage_backend", "b2"),
    storageService.from("photos").select("id", { count: "exact", head: true }),
  ]);
  const b2Bucket = lastRun?.bucket ?? (await b2BucketStats(storageService).catch(() => null));

  return (
    <div>
      <HideableBlock id="dash.status" title="Статуси прийому й посилань" className="mb-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <StatusChip status={ftp.running ? "active" : "off"}>
          <span className="inline-flex items-center gap-1">
            <Radio className="h-3 w-3" />
            {ftp.running ? "Прийом з камер: увімкнено" : "Прийом з камер: вимкнено"}
          </span>
        </StatusChip>
        <StatusChip status={momLinksActive ? "active" : "off"}>
          <span className="inline-flex items-center gap-1">
            <Mail className="h-3 w-3" />
            {momLinksActive ? "Посилання для мам: активні" : "Посилання для мам: вимкнено глобально"}
          </span>
        </StatusChip>
      </div>
      </HideableBlock>

      <HideableBlock id="dash.storage" title="Сховище" className="mb-4">
      <StorageGauge
        bucket={b2Bucket}
        asOf={lastRun?.finishedAt ?? (b2Bucket ? new Date().toISOString() : null)}
        movedFiles={movedFiles ?? 0}
        totalFiles={totalFiles ?? 0}
      />
      </HideableBlock>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <ClassFilterChips
          current={filter}
          hrefFor={(key) => (key ? `/?type=${key}` : "/")}
          countFor={(key) => allClasses.filter((c: any) => matchesClassFilter(c, key)).length}
        />
      </div>

      <HideableBlock id="dash.stats" title="Лічильники класів і учнів" className="mb-4">
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <Card menu={false}>
          <div className="text-[30px] font-extrabold text-purple-deep">{shownClasses.length}</div>
          <div className="text-xs font-semibold text-ink-soft">Активних класів</div>
        </Card>
        <Card menu={false}>
          <div className="text-[30px] font-extrabold text-purple-deep">{totalStudents}</div>
          <div className="text-xs font-semibold text-ink-soft">Учнів у роботі</div>
        </Card>
        <Card menu={false}>
          <div className="text-[30px] font-extrabold text-ink">{totalStaff}</div>
          <div className="text-xs font-semibold text-ink-soft">Персоналу (не рахується у фінансах)</div>
        </Card>
        <Card menu={false}>
          <div className="text-[30px] font-extrabold text-purple-deep">
            {totalStudents ? `${avgPercent}%` : "—"}
          </div>
          <div className="text-xs font-semibold text-ink-soft">Середній прогрес відбору</div>
        </Card>
      </div>
      </HideableBlock>

      <HideableBlock id="dash.finance" title="Фінанси" className="mb-4">
      <Card title="Фінанси" menu={false}>
        <div className="mb-3">
          <ConfirmedAsPaidToggle initial={confirmedAsPaid} />
        </div>
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <div>
            <div className="text-[22px] font-extrabold text-purple-deep">{potentialRevenue.toLocaleString("uk-UA")} ₴</div>
            <div className="text-xs font-semibold text-ink-soft">Потенційний дохід</div>
          </div>
          <div>
            <div className="text-[22px] font-extrabold text-ok">{paidRevenue.toLocaleString("uk-UA")} ₴</div>
            <div className="text-xs font-semibold text-ink-soft">Оплачено</div>
          </div>
          <div>
            <div className="text-[22px] font-extrabold text-ink">{paidCost.toLocaleString("uk-UA")} ₴</div>
            <div className="text-xs font-semibold text-ink-soft">Собівартість (оплачені)</div>
          </div>
          <div>
            <div className="text-[22px] font-extrabold text-purple-deep">{profit.toLocaleString("uk-UA")} ₴</div>
            <div className="text-xs font-semibold text-ink-soft">Прибуток</div>
          </div>
        </div>
        <p className="mt-3 text-[11px] text-ink-soft">
          Потенційний дохід — ціна × кількість учнів (без урахування статусу оплати, крім
          "Безкоштовно" — ці екземпляри повністю поза фінансовою статистикою). Прибуток —
          оплачено мінус собівартість лише вже оплачених екземплярів.
          {confirmedAsPaid && " Зараз учні, які завершили відбір, рахуються як оплачені."}
        </p>

        <div className="mt-4 border-t border-line pt-3.5">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-ink-soft">
            Хто на якому етапі — {shownFinance.length} учнів
          </div>
          <div className="flex flex-wrap gap-2">
            {(["not_ordered", "ordered", "partially_paid", "paid", "free"] as const).map((status) => (
              <span
                key={status}
                className={`rounded-full px-3 py-1.5 text-[12.5px] font-bold ${ORDER_STATUS_STYLE[status]}`}
              >
                {ORDER_STATUS_LABEL[status]}: {orderCounts[status]}
              </span>
            ))}
          </div>
        </div>
      </Card>
      </HideableBlock>

      <HideableBlock id="dash.progress" title="Прогрес відбору фото за класами">
      <Card title="Прогрес відбору фото за класами">
        <div className="flex flex-col gap-3.5">
          {classProgress.map((c) => (
            <div key={c.id} className="rounded-xl border border-line p-3.5">
              <div className="mb-2 flex items-center justify-between gap-3 text-[13.5px] font-bold">
                <span>{c.name}</span>
                <span className="flex items-center gap-2.5">
                  <span>{c.percent}%</span>
                  <a
                    href={`/classes/${c.id}/crm`}
                    className="inline-flex items-center gap-1 rounded-full bg-purple-pale px-3 py-1 text-[12px] font-bold text-purple-deep hover:bg-purple hover:text-white"
                  >
                    CRM <ArrowRight className="h-3.5 w-3.5" />
                  </a>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-purple-pale">
                <div className="h-full bg-purple" style={{ width: `${c.percent}%` }} />
              </div>
              <div className="mt-1.5 text-[11.5px] text-ink-soft">
                {c.studentsDone} з {c.studentsTotal} учнів завершили відбір
                {c.staffTotal > 0 && ` · персоналу: ${c.staffTotal}`}
              </div>
            </div>
          ))}
          {classProgress.length === 0 && (
            <p className="text-sm text-ink-soft">Класів ще немає — створіть перший на вкладці «Класи та папки».</p>
          )}
        </div>
      </Card>
      </HideableBlock>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <HideableBlock id="dash.categories" title="Фото за категоріями">
        <Card title="Фото за категоріями" menu={false}>
          {categorySegments.length > 0 ? (
            <Donut segments={categorySegments} centerLabel={totalPhotos} />
          ) : (
            <p className="text-sm text-ink-soft">Фото ще не завантажені.</p>
          )}
        </Card>
        </HideableBlock>
        <HideableBlock id="dash.album_types" title="Класи за типами альбомів">
        <Card title="Класи за типами альбомів" menu={false}>
          {albumTypeSegments.length > 0 ? (
            <Donut segments={albumTypeSegments} centerLabel={shownClasses.length} />
          ) : (
            <p className="text-sm text-ink-soft">Класів ще немає.</p>
          )}
        </Card>
        </HideableBlock>
      </div>
    </div>
  );
}
