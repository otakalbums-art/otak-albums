#!/usr/bin/env node
/**
 * Нічне перенесення JPEG-оригіналів з Supabase Storage у Backblaze B2
 * (RAW у хмару вантажаться одразу — ftp-ingest / ручне завантаження)
 * (systemd-таймер otak-b2 — щодня о 00:00 за Києвом, до кінця; запобіжник —
 * зупинка о 08:45, щоб не перетнутись із ранковою зйомкою).
 *
 * Для кожного фото з storage_backend = 'supabase' (старшого за 30 хв):
 *   1) скачуємо оригінал із Supabase;
 *   2) кладемо в B2 під тим самим ключем (= storage_path);
 *   3) ПЕРЕВІРЯЄМО в B2 розмір файлу;
 *   4) у базі: storage_backend = 'b2' — лише якщо storage_path не змінився
 *      за цей час (камера могла перенадіслати кадр);
 *   5) видаляємо оригінал із Supabase.
 * Мініатюри/preview/tiny лишаються в Supabase. Також прибирає з B2 копії з
 * черги b2_pending_deletes (видалені/замінені фото).
 *
 *   node scripts/move-to-b2.mjs            # перенести
 *   node scripts/move-to-b2.mjs --dry-run  # лише порахувати
 *   node scripts/move-to-b2.mjs --limit 5  # перенести не більше N (перевірка)
 *   node scripts/move-to-b2.mjs --raw --ignore-deadline  # разово: старі RAW із Supabase
 *
 * Оточення (.env.local): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * B2_KEY_ID, B2_APP_KEY, B2_BUCKET, B2_ENDPOINT, B2_REGION, FTP_CONTROL_SECRET (для push).
 */
import { createClient } from "@supabase/supabase-js";
import { S3Client, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { fileURLToPath } from "url";
import { Readable } from "stream";
import path from "path";
import fs from "fs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(ROOT, ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const LIMIT = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : Infinity;
// Ручний запуск у неробочий час (без запобіжника 08:45–23:30).
const IGNORE_DEADLINE = args.includes("--ignore-deadline");
// Разово: перенести старі RAW, що лишились у Supabase з часів до переходу на хмару
// (нові RAW одразу йдуть у B2). Звичайний нічний запуск бере лише JPEG.
const KIND = args.includes("--raw") ? "raw" : "jpeg";
// Сервер камер має лише 1 ГБ пам'яті (поруч приймач і аналіз облич) — файли
// не тримаємо в пам'яті цілком, а передаємо потоком; паралельно — 2.
const CONCURRENCY = 2;
const ATTEMPTS = 3;
const MIN_AGE_MS = 30 * 60_000;

const log = (m) => console.log(`[b2] ${m}`);
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const BUCKET = process.env.B2_BUCKET;
const s3 = new S3Client({
  endpoint: process.env.B2_ENDPOINT,
  region: process.env.B2_REGION,
  credentials: { accessKeyId: process.env.B2_KEY_ID, secretAccessKey: process.env.B2_APP_KEY },
  forcePathStyle: true,
});
if (!BUCKET || !process.env.B2_KEY_ID) {
  log("✗ немає B2_* у .env.local");
  process.exit(1);
}

/** Запобіжник: о 08:45 за Києвом зупиняємось (зйомки — з 09:00). */
function pastDeadline() {
  if (IGNORE_DEADLINE) return false;
  const kyiv = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Kyiv" }));
  const h = kyiv.getHours() + kyiv.getMinutes() / 60;
  return h >= 8.75 && h < 23.5;
}

async function notify(title, body) {
  const secret = process.env.FTP_CONTROL_SECRET;
  if (!secret) return;
  const url = `${(process.env.ADMIN_URL || "https://admin.otakalbums.online").replace(/\/$/, "")}/api/push/internal`;
  await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
    body: JSON.stringify({ tab: "ftp", title, body, url: "/ftp-import" }),
  }).catch(() => {});
}

async function pending(limit) {
  const before = new Date(Date.now() - MIN_AGE_MS).toISOString();
  const { data, error } = await supabase
    .from("photos")
    .select("id, storage_path, file_kind, filename")
    .eq("storage_backend", "supabase")
    .eq("file_kind", KIND) // RAW у хмару йдуть одразу при завантаженні; --raw — разово для старих
    .lt("uploaded_at", before)
    .order("uploaded_at")
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

let moved = 0;
let bytesMoved = 0;
let failed = 0;
const failures = [];

/** Кілька спроб із паузою — мережеві збої й тимчасові помилки Backblaze/Supabase. */
async function withRetry(label, fn) {
  let last;
  for (let i = 1; i <= ATTEMPTS; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (i < ATTEMPTS) await new Promise((r) => setTimeout(r, 3000 * i));
    }
  }
  throw new Error(`${label}: ${last?.message ?? last}`);
}

/** Supabase -> B2 потоком (без буфера на весь файл). Повертає розмір у байтах. */
async function copyToB2(p) {
  const { data: signed, error } = await supabase.storage.from("photos").createSignedUrl(p.storage_path, 900);
  if (error || !signed?.signedUrl) throw new Error(`немає посилання в Supabase: ${error?.message ?? "порожньо"}`);
  const res = await fetch(signed.signedUrl);
  if (!res.ok || !res.body) throw new Error(`не скачався з Supabase: HTTP ${res.status}`);
  const size = Number(res.headers.get("content-length"));
  if (!size) throw new Error("Supabase не повідомив розмір файлу");
  const contentType = p.file_kind === "jpeg" ? "image/jpeg" : "application/octet-stream";
  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: p.storage_path,
      Body: Readable.fromWeb(res.body),
      ContentLength: size,
      ContentType: contentType,
    })
  );
  const head = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: p.storage_path }));
  if (Number(head.ContentLength) !== size) throw new Error(`розмір у B2 ${head.ContentLength} ≠ ${size}`);
  return size;
}

async function moveOne(p) {
  const size = await withRetry("копіювання", () => copyToB2(p));
  const body = { length: size };
  // Лише якщо файл фото не замінили, поки ми копіювали.
  const { data: updated, error: updErr } = await supabase
    .from("photos")
    .update({ storage_backend: "b2", moved_to_b2_at: new Date().toISOString() })
    .eq("id", p.id)
    .eq("storage_path", p.storage_path)
    .eq("storage_backend", "supabase")
    .select("id");
  if (updErr) throw updErr;
  if (!updated?.length) {
    // Фото замінили/видалили — наша копія в B2 зайва.
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: p.storage_path })).catch(() => {});
    return;
  }
  try {
    await withRetry("видалення з Supabase", async () => {
      const { error: rmErr } = await supabase.storage.from("photos").remove([p.storage_path]);
      if (rmErr) throw rmErr;
    });
  } catch (e) {
    // Не страшно: фото вже читається з B2; лишня копія в Supabase лише займає місце.
    log(`⚠ ${p.filename}: у B2 є, але з Supabase не видалився (${e.message})`);
  }
  moved++;
  bytesMoved += body.length;
}

async function cleanupDeleted() {
  let removed = 0;
  for (;;) {
    const { data } = await supabase.from("b2_pending_deletes").select("path").limit(200);
    if (!data?.length) break;
    for (const { path: key } of data) {
      if (!DRY) {
        await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key })).catch((e) => log(`⚠ видалення ${key}: ${e.message}`));
        await supabase.from("b2_pending_deletes").delete().eq("path", key);
      }
      removed++;
    }
    if (DRY) break;
  }
  return removed;
}

/** Скільки займає кошик (без службової папки _status/). */
async function bucketStats() {
  let objects = 0;
  let bytes = 0;
  let token;
  do {
    const r = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, ContinuationToken: token, MaxKeys: 1000 }));
    for (const o of r.Contents ?? []) {
      if (o.Key.startsWith("_status/")) continue;
      objects++;
      bytes += Number(o.Size ?? 0);
    }
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return { objects, bytes };
}

/** Підсумок запуску — для розділу «Сховище» й шкали на дашборді (читає адмінка). */
async function writeStatus(summary) {
  await s3
    .send(
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: "_status/last-run.json",
        Body: JSON.stringify(summary, null, 2),
        ContentType: "application/json",
      })
    )
    .catch((e) => log(`⚠ не вдалося записати підсумок: ${e.message}`));
}

const started = Date.now();
if (DRY) {
  const { count } = await supabase
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("storage_backend", "supabase")
    .eq("file_kind", KIND);
  log(`[dry-run] ${KIND.toUpperCase()} чекають перенесення: ${count}`);
  process.exit(0);
}

log("старт");
let stoppedByDeadline = false;
// Файли, що не вдалися навіть після повторних спроб, цього запуску більше не
// беремо — щоб один «битий» файл не блокував решту (вони в списку помилок).
const failedIds = new Set();
outer: for (;;) {
  const want = Math.min(60, LIMIT - moved - failed);
  if (want <= 0) break;
  const batch = (await pending(want + failedIds.size)).filter((p) => !failedIds.has(p.id)).slice(0, want);
  if (!batch.length) break;
  const queue = [...batch];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length) {
        const p = queue.shift();
        try {
          await moveOne(p);
        } catch (e) {
          failedIds.add(p.id);
          failed++;
          failures.push(`${p.filename}: ${e.message}`);
          log(`✗ ${p.filename}: ${e.message}`);
        }
      }
    })
  );
  if (moved > 0 && moved % 300 < 60) log(`… перенесено ${moved} (${(bytesMoved / 1e9).toFixed(2)} ГБ)`);
  if (moved + failed >= LIMIT) break;
  if (pastDeadline()) {
    stoppedByDeadline = true;
    break outer;
  }
}
const cleaned = await cleanupDeleted();
const mins = Math.round((Date.now() - started) / 60_000);
const bucket = await bucketStats().catch(() => null);
const { count: pendingAfter } = await supabase
  .from("photos")
  .select("id", { count: "exact", head: true })
  .eq("storage_backend", "supabase")
  .eq("file_kind", "jpeg");
await writeStatus({
  startedAt: new Date(started).toISOString(),
  finishedAt: new Date().toISOString(),
  moved,
  bytesMoved,
  failed,
  failures: failures.slice(0, 20),
  cleaned,
  stoppedByDeadline,
  pendingAfter: pendingAfter ?? null,
  bucket,
});
log(
  `готово за ${mins} хв: перенесено ${moved} (${(bytesMoved / 1e9).toFixed(2)} ГБ), помилок ${failed}, прибрано з B2 ${cleaned}` +
    (stoppedByDeadline ? " — зупинено о 08:45, решта наступної ночі" : "")
);
if (failed || stoppedByDeadline) {
  await notify(
    "Нічне перенесення в Backblaze",
    `Перенесено ${moved} файлів (${(bytesMoved / 1e9).toFixed(1)} ГБ). ` +
      (failed ? `Помилок: ${failed} (напр. ${failures[0]}). ` : "") +
      (stoppedByDeadline ? "Зупинено о 08:45 — решта наступної ночі." : "")
  );
}
