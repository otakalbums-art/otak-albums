/**
 * Обличчя на фото (supabase/migrations/0019_faces.sql). Відбитки рахує
 * apps/admin/scripts/face-worker.py (OpenCV SFace, 128 чисел, нормовані).
 *
 * Пошук дитини працює «серіями»: фотограф знімає дитину серією сусідніх
 * кадрів, тож усереднений відбиток серії набагато надійніший за один кадр
 * (на тесті «Старша 1»: серії однієї дитини 0.89–0.98, різних — до 0.69).
 */
import { fetchAllRows } from "./paginate";
import { compareFilenames } from "./photo-variants";

export type FaceRow = { photo_id: string; face_index: number; box: number[]; embedding: number[] };
export type FacePhoto = { id: string; filename: string };

/** Пороги підібрані на реальних фото (див. опис вище). */
export const FACE_THRESHOLDS = {
  seriesLink: 0.45, // сусідні кадри — одна серія, якщо схожість ≥ цього
  seriesGap: 8, // і різниця номерів кадрів ≤ цього
  seriesMatch: 0.75, // серія — та сама дитина, що й запит
  faceMatch: 0.67, // окреме обличчя (напр. на груповому фото) — та сама дитина (плато 0.66–0.70 на тесті)
  seriesMatchStrict: 0.85, // перший, суворий прохід (див. findChildPhotos)
  faceMatchStrict: 0.7,
};

function dot(a: number[], b: number[]) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
function normalize(v: number[]) {
  const n = Math.sqrt(dot(v, v)) || 1;
  return v.map((x) => x / n);
}
function mean(vs: number[][]) {
  const out = new Array(vs[0].length).fill(0);
  for (const v of vs) for (let i = 0; i < v.length; i++) out[i] += v[i];
  return normalize(out);
}
function frameNumber(filename: string) {
  const all = filename.match(/\d+/g);
  return all ? Number(all[all.length - 1]) : -1;
}

/** Усі обличчя класу (сторінками — їх може бути понад тисячу). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadClassFaces(supabase: any, classId: string): Promise<FaceRow[]> {
  return fetchAllRows<FaceRow>((from, to) =>
    supabase
      .from("photo_faces")
      .select("photo_id, face_index, box, embedding")
      .eq("class_id", classId)
      .order("id")
      .range(from, to)
  );
}

/**
 * Фото, на яких та сама дитина, що й обличчя faceIndex на фото photoId.
 * photos — фото, які можна показати (видимі батькам JPEG класу).
 */
export function findChildPhotos(photos: FacePhoto[], faces: FaceRow[], photoId: string, faceIndex: number) {
  const T = FACE_THRESHOLDS;
  const visible = new Map(photos.map((p) => [p.id, p]));
  const byPhoto = new Map<string, FaceRow[]>();
  for (const f of faces) {
    if (!visible.has(f.photo_id)) continue;
    const list = byPhoto.get(f.photo_id) ?? [];
    list.push({ ...f, embedding: normalize(f.embedding) });
    byPhoto.set(f.photo_id, list);
  }
  const selected = byPhoto.get(photoId)?.find((f) => f.face_index === faceIndex);
  if (!selected) return null;

  // Серії за головним (найбільшим, face_index 0) обличчям кадру, у порядку номерів кадрів.
  const ordered = photos
    .filter((p) => byPhoto.get(p.id)?.some((f) => f.face_index === 0))
    .sort((a, b) => compareFilenames(a.filename, b.filename));
  const series: { ids: string[]; embs: number[][] }[] = [];
  let prev: { frame: number; emb: number[] } | null = null;
  for (const p of ordered) {
    const emb = byPhoto.get(p.id)!.find((f) => f.face_index === 0)!.embedding;
    const frame = frameNumber(p.filename);
    if (prev && frame - prev.frame <= T.seriesGap && dot(emb, prev.emb) >= T.seriesLink) {
      series[series.length - 1].ids.push(p.id);
      series[series.length - 1].embs.push(emb);
    } else {
      series.push({ ids: [p.id], embs: [emb] });
    }
    prev = { frame, emb };
  }
  const centroids = series.map((s) => mean(s.embs));

  // Запит: серія, до якої належить обране обличчя (або найсхожіша серія для
  // обличчя з групового фото); якщо такої немає — саме обличчя.
  let query = selected.embedding;
  const own = selected.face_index === 0 ? series.findIndex((s) => s.ids.includes(photoId)) : -1;
  if (own >= 0) {
    query = centroids[own];
  } else {
    let best = -1;
    let bestSim = T.seriesMatch;
    centroids.forEach((c, i) => {
      const s = dot(c, selected.embedding);
      if (s >= bestSim) {
        best = i;
        bestSim = s;
      }
    });
    if (best >= 0) query = centroids[best];
  }

  // Прохід: серії, схожі на запит, + окремі обличчя (групові фото), схожі на запит.
  // Повертає знайдені фото й найсхожіше обличчя на кожному.
  function pass(q: number[], seriesT: number, faceT: number) {
    const found = new Map<string, number[]>();
    centroids.forEach((c, i) => {
      if (dot(c, q) < seriesT) return;
      for (const id of series[i].ids) found.set(id, byPhoto.get(id)!.find((f) => f.face_index === 0)!.embedding);
    });
    for (const [pid, list] of byPhoto) {
      const best = list.reduce((a, b) => (dot(b.embedding, q) > dot(a.embedding, q) ? b : a));
      if (dot(best.embedding, q) >= faceT && !found.has(pid)) found.set(pid, best.embedding);
    }
    return found;
  }

  // Два проходи: спершу суворо (лише найнадійніші фото дитини), потім шукаємо
  // ще раз за усередненим обличчям з усіх знайдених — так знаходяться її фото
  // в іншому одязі/серії, а схожі чужі діти не проходять (тест «Старша 1»).
  const strict = pass(query, T.seriesMatchStrict, T.faceMatchStrict);
  const refined = strict.size >= 3 ? mean([...strict.values()]) : query;
  const result = pass(refined, T.seriesMatch, T.faceMatch);
  result.set(photoId, selected.embedding);
  return [...result.keys()];
}

export type OwnChildResult =
  | { status: "ok"; ids: string[] }
  | { status: "choose"; options: { photoId: string; faceIndex: number; box: number[] }[] }
  | { status: "empty" };

/**
 * Хто «моя дитина» для батьків: обличчя, яке найчастіше трапляється на фото
 * ownIds (обране + вибір для альбому). Рахуємо за портретами (одне обличчя на
 * кадрі): кожен ще не пояснений портрет дає людину, її «голоси» — скільки
 * фото з ownIds знайшлося для неї. Якщо явного лідера немає (двійко дітей
 * порівну, або є лише групове фото) — просимо батьків вибрати, а не вгадуємо.
 */
export function findOwnChild(photos: FacePhoto[], faces: FaceRow[], ownIds: string[]): OwnChildResult {
  const visible = new Set(photos.map((p) => p.id));
  const own = new Set(ownIds.filter((id) => visible.has(id)));
  const byPhoto = new Map<string, FaceRow[]>();
  for (const f of faces) if (own.has(f.photo_id)) byPhoto.set(f.photo_id, [...(byPhoto.get(f.photo_id) ?? []), f]);
  if (!byPhoto.size) return { status: "empty" };

  const option = (f: FaceRow) => ({ photoId: f.photo_id, faceIndex: f.face_index, box: f.box });
  const portraits = [...byPhoto.values()].filter((list) => list.length === 1).map((list) => list[0]);
  if (!portraits.length) {
    const fewest = [...byPhoto.values()].reduce((a, b) => (b.length < a.length ? b : a));
    return { status: "choose", options: fewest.slice(0, 24).map(option) };
  }

  const people: { face: FaceRow; ids: string[]; votes: number }[] = [];
  const explained = new Set<string>();
  for (const face of portraits) {
    if (explained.has(face.photo_id)) continue;
    if (people.length >= 12) break; // обрано фото багатьох дітей — далі рахувати немає сенсу
    const ids = findChildPhotos(photos, faces, face.photo_id, face.face_index) ?? [face.photo_id];
    const mine = ids.filter((id) => own.has(id));
    mine.forEach((id) => explained.add(id));
    people.push({ face, ids, votes: mine.length });
  }
  people.sort((a, b) => b.votes - a.votes);
  if (people.length === 1 || people[0].votes >= 2 * people[1].votes) return { status: "ok", ids: people[0].ids };
  return { status: "choose", options: people.map((p) => option(p.face)) };
}

/** Ціль автосортування для кадру з count облич за правилами категорій (або null). */
export function autoSortTarget(
  category: string,
  count: number,
  rules: { single?: string; multi?: string }
): string | null {
  const eligible = new Set([rules.single, rules.multi, "uncategorized"].filter(Boolean) as string[]);
  const target = count === 1 ? rules.single : count >= 2 ? rules.multi : undefined;
  return target && eligible.has(category) && category !== target ? target : null;
}
