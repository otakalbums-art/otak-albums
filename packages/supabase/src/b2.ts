/**
 * Оригінали фото (JPEG/RAW) у Backblaze B2 — supabase/migrations/0020_b2_storage.sql.
 *
 * Вдень фото лежать у Supabase Storage; щоночі сервер камер
 * (apps/admin/scripts/move-to-b2.mjs) переносить ОРИГІНАЛИ в B2 і ставить
 * photos.storage_backend = 'b2'. Ключ об'єкта в B2 = той самий storage_path.
 * Мініатюри/preview/tiny лишаються в Supabase (галереї — без змін).
 *
 * Для всіх, хто видає посилання на оригінал (завантаження, ZIP, «Відкрити
 * JPEG», CRM) — signOriginals(): сам вибирає Supabase чи B2 для кожного файлу.
 * Ключі B2 — у таблиці app_secrets (лише service_role) або в env B2_*.
 */
import { S3Client, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export type StorageBackend = "supabase" | "b2";
export type OriginalRef = { storage_path: string; storage_backend?: string | null; filename?: string | null };

type B2Config = { keyId: string; appKey: string; bucket: string; endpoint: string; region: string };

let cached: { config: B2Config | null; at: number } | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadB2Config(supabase: any): Promise<B2Config | null> {
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.config;
  let values: Record<string, string> = {};
  try {
    const { data } = await supabase.from("app_secrets").select("key, value").like("key", "b2_%");
    values = Object.fromEntries((data ?? []).map((r: { key: string; value: string }) => [r.key, r.value]));
  } catch {
    // таблиці ще немає — пробуємо env
  }
  const pick = (k: string, env: string) => values[k] || process.env[env] || "";
  const config: B2Config = {
    keyId: pick("b2_key_id", "B2_KEY_ID"),
    appKey: pick("b2_app_key", "B2_APP_KEY"),
    bucket: pick("b2_bucket", "B2_BUCKET"),
    endpoint: pick("b2_endpoint", "B2_ENDPOINT"),
    region: pick("b2_region", "B2_REGION"),
  };
  const ok = config.keyId && config.appKey && config.bucket && config.endpoint && config.region;
  cached = { config: ok ? config : null, at: Date.now() };
  return cached.config;
}

let client: { s3: S3Client; keyId: string } | null = null;
function s3For(c: B2Config) {
  if (!client || client.keyId !== c.keyId) {
    client = {
      keyId: c.keyId,
      s3: new S3Client({
        endpoint: c.endpoint,
        region: c.region,
        credentials: { accessKeyId: c.keyId, secretAccessKey: c.appKey },
        forcePathStyle: true,
      }),
    };
  }
  return client.s3;
}

function contentDisposition(filename: string, inline: boolean) {
  const ascii = filename.replace(/[^\x20-\x7e]|"/g, "_");
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/**
 * Підписані посилання на оригінали: Map(storage_path -> url).
 * download — додати Content-Disposition (зберегти файл під його назвою);
 * без download — для перегляду/fetch у браузері (ZIP пакує браузер).
 */
export async function signOriginals(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  refs: OriginalRef[],
  opts: { expiresIn?: number; download?: boolean } = {}
): Promise<Map<string, string>> {
  const expiresIn = opts.expiresIn ?? 3600;
  const result = new Map<string, string>();
  const inB2 = refs.filter((r) => r.storage_backend === "b2");
  const inSupabase = refs.filter((r) => r.storage_backend !== "b2");

  // Supabase: пачками по 500 (ліміт 1000 шляхів на запит). З download —
  // по одному (createSignedUrls не вміє Content-Disposition на кожен файл).
  if (opts.download) {
    await Promise.all(
      inSupabase.map(async (r) => {
        const { data } = await supabase.storage
          .from("photos")
          .createSignedUrl(r.storage_path, expiresIn, { download: r.filename || true });
        if (data?.signedUrl) result.set(r.storage_path, data.signedUrl);
      })
    );
  } else {
    const paths = [...new Set(inSupabase.map((r) => r.storage_path))];
    for (let i = 0; i < paths.length; i += 500) {
      const { data } = await supabase.storage.from("photos").createSignedUrls(paths.slice(i, i + 500), expiresIn);
      for (const s of data ?? []) if (s.path && s.signedUrl) result.set(s.path, s.signedUrl);
    }
  }

  if (inB2.length) {
    const config = await loadB2Config(supabase);
    if (!config) throw new Error("Backblaze B2 не налаштовано (app_secrets / B2_*)");
    const s3 = s3For(config);
    // Підпис рахується локально (без запиту в мережу) — швидко навіть для тисяч файлів.
    await Promise.all(
      inB2.map(async (r) => {
        const url = await getSignedUrl(
          s3,
          new GetObjectCommand({
            Bucket: config.bucket,
            Key: r.storage_path,
            ...(opts.download && r.filename ? { ResponseContentDisposition: contentDisposition(r.filename, false) } : {}),
          }),
          { expiresIn: Math.min(expiresIn, 7 * 24 * 3600) }
        );
        result.set(r.storage_path, url);
      })
    );
  }
  return result;
}

/** Одне посилання на оригінал (для редіректів «Завантажити» / «Відкрити»). */
export async function signOriginal(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  ref: OriginalRef,
  opts: { expiresIn?: number; download?: boolean } = {}
) {
  return (await signOriginals(supabase, [ref], opts)).get(ref.storage_path) ?? null;
}

export type B2RunStatus = {
  startedAt: string;
  finishedAt: string;
  moved: number;
  bytesMoved: number;
  failed: number;
  failures: string[];
  cleaned: number;
  stoppedByDeadline: boolean;
  pendingAfter: number | null;
  bucket: { objects: number; bytes: number } | null;
};

/** Підсумок останньої нічної задачі (apps/admin/scripts/move-to-b2.mjs пише _status/last-run.json). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readB2RunStatus(supabase: any): Promise<B2RunStatus | null> {
  const config = await loadB2Config(supabase);
  if (!config) return null;
  try {
    const r = await s3For(config).send(new GetObjectCommand({ Bucket: config.bucket, Key: "_status/last-run.json" }));
    return JSON.parse((await r.Body?.transformToString()) ?? "null");
  } catch {
    return null; // ще не було жодного запуску
  }
}

/** Обсяг кошика наживо (перебір усіх об'єктів — кілька запитів на кожні 1000 файлів). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function b2BucketStats(supabase: any): Promise<{ objects: number; bytes: number } | null> {
  const config = await loadB2Config(supabase);
  if (!config) return null;
  const s3 = s3For(config);
  let objects = 0;
  let bytes = 0;
  let token: string | undefined;
  do {
    const r = await s3.send(new ListObjectsV2Command({ Bucket: config.bucket, ContinuationToken: token, MaxKeys: 1000 }));
    for (const o of r.Contents ?? []) {
      if (o.Key?.startsWith("_status/")) continue;
      objects++;
      bytes += Number(o.Size ?? 0);
    }
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return { objects, bytes };
}

/** Запланований обсяг (2 ТБ) і ціна Backblaze B2 — для шкали на дашборді. */
export const B2_PLAN_BYTES = 2e12;
export const B2_PRICE_PER_TB = 6.95;

/**
 * Посилання на ЗАПИС файлу в B2 з браузера (ручне завантаження RAW — RAW
 * одразу йдуть у хмару, минаючи Supabase). Браузер робить PUT з тим самим
 * Content-Type. CORS кошика дозволяє PUT лише з адмінки.
 */
export async function presignB2Upload(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  path: string,
  contentType: string,
  expiresIn = 3600
) {
  const config = await loadB2Config(supabase);
  if (!config) throw new Error("Backblaze B2 не налаштовано");
  return getSignedUrl(s3For(config), new PutObjectCommand({ Bucket: config.bucket, Key: path, ContentType: contentType }), {
    expiresIn,
  });
}

/** Розмір файлу в B2 або null, якщо його там немає. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function b2ObjectSize(supabase: any, path: string): Promise<number | null> {
  const config = await loadB2Config(supabase);
  if (!config) return null;
  try {
    const head = await s3For(config).send(new HeadObjectCommand({ Bucket: config.bucket, Key: path }));
    return Number(head.ContentLength ?? 0);
  } catch {
    return null;
  }
}
