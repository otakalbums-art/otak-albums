/**
 * Спільне для особистого кабінету дитини (apps/client/app/cabinet) і CRM
 * адмінки: realtime-сповіщення про зміни в класі, часові слоти, анкета.
 * supabase/migrations/0013_parent_cabinet.sql
 */

/** maxLength — скільки символів можна ввести у відповідь (місце в макеті альбому); немає — без обмеження. */
export type Question = { key: string; label: string; maxLength?: number };

/** Анкета садочка — як у спільній Google-таблиці групи. */
export const KINDERGARTEN_QUESTIONS: Question[] = [
  { key: "dream", label: "Моя мрія", maxLength: 70 },
  { key: "career", label: "Ким хочу стати", maxLength: 20 },
  { key: "color", label: "Улюблений колір", maxLength: 20 },
  { key: "food", label: "Улюблена страва", maxLength: 20 },
  { key: "hobby", label: "Моє хобі", maxLength: 20 },
];

export function parseQuestions(raw: unknown): Question[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((q) => q && typeof q.key === "string" && typeof q.label === "string" && q.label.trim())
    .map((q) => {
      const max = Number(q.maxLength);
      return Number.isInteger(max) && max >= 1 && max <= 1000
        ? { key: q.key, label: q.label.trim(), maxLength: max }
        : { key: q.key, label: q.label.trim() };
    });
}

/** Відповідь задовга для цього питання — текст помилки, інакше null. */
export function answerTooLong(q: Question, answer: string) {
  return q.maxLength && answer.trim().length > q.maxLength
    ? `«${q.label}»: не більше ${q.maxLength} символів (зараз ${answer.trim().length})`
    : null;
}

/** Канал realtime класу: і адмінська CRM, і кабінети батьків слухають його й перезапитують дані. */
export function classChannel(classId: string) {
  return `class-${classId}`;
}

/**
 * Повідомити всіх, хто дивиться клас, що дані змінились (без самих даних —
 * клієнти перезапитують їх через свої API з перевіркою доступу).
 * Помилки не прокидаємо: сама зміна вже збережена.
 */
export async function broadcastClassChange(classId: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: classChannel(classId), event: "changed", payload: {} }] }),
      cache: "no-store",
    });
  } catch (err) {
    console.error("[realtime] broadcast failed:", err);
  }
}

/** "14:07:00" | "14:07" -> "14:07" */
export function hhmm(time: string | null | undefined) {
  return time ? time.slice(0, 5) : null;
}

function toMinutes(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function toHHMM(t: number) {
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

// --- Часові групи (supabase/migrations/0014_time_groups.sql) ------------------

/**
 * count — скільки дітей у групі задав адмін (необов'язково). Якщо задано,
 * слотів рівно стільки (не більше, ніж вміщає проміжок з кроком interval).
 */
export type TimeGroup = {
  id: string;
  name: string;
  color: string;
  start: string;
  end: string;
  interval: number;
  count?: number;
};

/** Кольори для нових груп по черзі — добре читаються і з білим текстом. */
export const GROUP_COLORS = ["#8C57A8", "#2F80ED", "#27AE60", "#F2994A", "#EB5757", "#00A3A3", "#C2185B", "#6D4C41"];

const TIME_RE = /^\d{2}:\d{2}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function defaultGroupName(index: number) {
  return `Група ${index + 1}`;
}

/** Нормалізує групи з БД/запиту: відкидає зламані, підставляє назву й колір за замовчуванням. */
export function parseTimeGroups(raw: unknown): TimeGroup[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((g) => g && TIME_RE.test(g.start) && TIME_RE.test(g.end) && Number(g.interval) >= 1)
    .map((g, i) => ({
      id: typeof g.id === "string" && g.id ? g.id : `g${i + 1}`,
      name: typeof g.name === "string" && g.name.trim() ? g.name.trim() : defaultGroupName(i),
      color: COLOR_RE.test(g.color) ? g.color : GROUP_COLORS[i % GROUP_COLORS.length],
      start: g.start,
      end: g.end,
      interval: Math.min(240, Math.round(Number(g.interval))),
      ...(Number.isInteger(Number(g.count)) && Number(g.count) >= 1 ? { count: Math.min(300, Number(g.count)) } : {}),
    }));
}

/** Слоти групи: від start (вкл.) до end (не вкл.) з кроком interval. */
export function groupSlots(group: Pick<TimeGroup, "start" | "end" | "interval" | "count">): string[] {
  if (!TIME_RE.test(group.start) || !TIME_RE.test(group.end) || !(group.interval >= 1)) return [];
  const max = group.count && group.count >= 1 ? group.count : 300;
  const slots: string[] = [];
  for (let t = toMinutes(group.start); t < toMinutes(group.end) && slots.length < max; t += group.interval) {
    slots.push(toHHMM(t));
  }
  return slots;
}

/** Хвилин на дитину, щоб N дітей рівномірно вмістились у проміжок start–end. */
export function intervalForCount(start: string, end: string, count: number) {
  if (!TIME_RE.test(start) || !TIME_RE.test(end) || !(count >= 1)) return null;
  const duration = toMinutes(end) - toMinutes(start);
  if (duration <= 0) return null;
  return Math.max(1, Math.min(240, Math.floor(duration / count)));
}

/** Усі слоти всіх груп по порядку, без дублів (перетин груп — слот належить першій). */
export function allSlots(groups: TimeGroup[]): { time: string; groupId: string }[] {
  const seen = new Set<string>();
  const out: { time: string; groupId: string }[] = [];
  for (const g of groups) {
    for (const time of groupSlots(g)) {
      if (seen.has(time)) continue;
      seen.add(time);
      out.push({ time, groupId: g.id });
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/** Група, в чий проміжок потрапляє час (навіть якщо адмін поставив його поза сіткою). */
export function groupForTime(groups: TimeGroup[], time: string | null): TimeGroup | null {
  if (!time) return null;
  const t = toMinutes(time);
  return groups.find((g) => t >= toMinutes(g.start) && t < toMinutes(g.end)) ?? null;
}

/**
 * Старші класи (9–11) користуються кабінетом самі, тож тексти звертаються до
 * учня («мої фото»), а не до батьків («моя дитина»). Номер класу — з назви: «9-В», «11 А».
 */
export function isSeniorClass(kind: string | null | undefined, name: string | null | undefined) {
  if (kind === "kindergarten") return false;
  const grade = Number(/^\s*(\d+)/.exec(name ?? "")?.[1]);
  return grade >= 9 && grade <= 11;
}

/** Підпис класу скрізь однаковий: спершу заклад, потім клас чи група — «ТЗОШ 7, 4А». */
export function classTitle(schoolName: string | null | undefined, className: string | null | undefined) {
  return [schoolName, className].filter(Boolean).join(", ");
}

/**
 * Прізвище чи ім'я, введене вручну: без зайвих пробілів, лише літери, апостроф,
 * дефіс, крапка. null — порожнє, задовге або з недозволеними символами.
 */
export function cleanPersonName(value: unknown) {
  const name = String(value ?? "").replace(/\s+/g, " ").trim();
  return name.length <= 60 && /^\p{L}[\p{L}\p{M}'’ʼ`.\- ]*$/u.test(name) ? name : null;
}
export const NAME_ERROR = "Вкажіть прізвище та ім'я: лише літери, апостроф і дефіс";
export const NAME_TAKEN_ERROR = "У класі вже є дитина з таким прізвищем та ім'ям";

/**
 * Вступ повідомлення з персональними посиланнями (CRM → «Повідомлення з
 * посиланнями»). Задається для типу альбому в «Кнопки та тексти»
 * (album_types.links_intro, 0033). Підстановки: {клас}, {дата}; рядок з
 * {дата} пропускається, якщо дати зйомки ще немає.
 */
export const DEFAULT_LINKS_INTRO =
  "{клас} — персональні посилання для батьків\nФотосесія: {дата}\nЗа своїм посиланням можна обрати час, заповнити анкету й пізніше переглянути фото.";

export function renderLinksIntro(template: string | null | undefined, title: string, date: string | null) {
  const t = (template ?? "").trim() ? (template as string) : DEFAULT_LINKS_INTRO;
  return t
    .split("\n")
    .filter((line) => date || !line.includes("{дата}"))
    .map((line) => line.split("{клас}").join(title).split("{дата}").join(date ?? ""))
    .join("\n")
    .trim();
}

/**
 * Номер телефону для «Безпеки» (0033): зберігаємо як 380XXXXXXXXX.
 * Приймає «067 123 45 67», «0671234567», «+380671234567», «380…», «671234567».
 */
export function normalizePhone(input: unknown): string | null {
  const d = String(input ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("380")) return d;
  if (d.length === 11 && d.startsWith("80")) return "3" + d;
  if (d.length === 10 && d.startsWith("0")) return "38" + d;
  if (d.length === 9) return "380" + d;
  return null;
}

/** 380671234567 -> «+38 067 123 45 67». */
export function formatPhone(phone: string | null | undefined) {
  if (!phone || phone.length !== 12) return phone ?? "";
  const l = phone.slice(2);
  return `+38 ${l.slice(0, 3)} ${l.slice(3, 6)} ${l.slice(6, 8)} ${l.slice(8)}`;
}
