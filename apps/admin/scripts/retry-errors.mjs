/**
 * Дозавантажує файли, які приймач не зміг вивантажити (лежать у
 * .photo-drop/<class>/<category>/_errors/ на сервері камер і самі не зникають).
 * Порядок той самий, що в ftp-ingest.mjs: JPEG — у Supabase з мініатюрами,
 * RAW — одразу в Backblaze B2, потім рядок у photos, копія — в _ingested.
 * Файл, який на платформі вже є, пропускаємо й не чіпаємо.
 *
 *   node scripts/retry-errors.mjs --dry-run  # лише показати
 *   node scripts/retry-errors.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { S3Client, PutObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { uploadVariants } from "./photo-variants.mjs";
import { randomUUID } from "crypto";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const line of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const DRY = process.argv.includes("--dry-run");
const DROP = path.join(ROOT, ".photo-drop");
const RAW = new Set(["cr2", "cr3", "nef", "nrw", "arw", "sr2", "raf", "orf", "rw2", "pef", "srw", "x3f", "dng"]);
const log = (m) => console.log(`[retry] ${m}`);

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const Bucket = process.env.B2_BUCKET;
const b2 = new S3Client({
  endpoint: process.env.B2_ENDPOINT,
  region: process.env.B2_REGION,
  credentials: { accessKeyId: process.env.B2_KEY_ID, secretAccessKey: process.env.B2_APP_KEY },
  forcePathStyle: true,
});

async function retry(classId, categoryDir, filename) {
  const file = path.join(DROP, classId, categoryDir, "_errors", filename);
  const ext = filename.split(".").pop().toLowerCase();
  const isJpeg = ext === "jpg" || ext === "jpeg";
  if (!isJpeg && !RAW.has(ext)) return log(`пропускаю (невідомий формат): ${filename}`);

  const { data: same, error } = await supabase.from("photos").select("id").eq("class_id", classId).eq("filename", filename).limit(1);
  if (error) throw error;
  if (same.length) return log(`вже є на платформі: ${filename}`);

  let category = categoryDir;
  if (!isJpeg) {
    // RAW — у категорію свого JPEG.
    const base = filename.replace(/\.[^.]+$/, "").toLowerCase();
    const { data: jpegs } = await supabase
      .from("photos").select("filename, category").eq("class_id", classId).eq("file_type", "jpeg").ilike("filename", `${base}.%`);
    const twin = (jpegs ?? []).find((t) => t.filename.replace(/\.[^.]+$/, "").toLowerCase() === base);
    if (twin) category = twin.category;
  }
  const bytes = fs.readFileSync(file);
  if (isJpeg && !(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.subarray(-64).includes(Buffer.from([0xff, 0xd9])))) {
    return log(`✗ обрізаний файл, пропускаю: ${filename}`);
  }
  if (DRY) return log(`дозавантажив би: ${filename} -> ${classId}/${category} (${bytes.length} байт)`);

  const storagePath = `${classId}/${category}/${isJpeg ? "JPEG" : "RAW"}/${randomUUID()}-${filename}`;
  if (isJpeg) {
    const { error: e } = await supabase.storage.from("photos").upload(storagePath, bytes, { contentType: "image/jpeg", upsert: false });
    if (e) throw e;
    await uploadVariants(supabase, storagePath, bytes, log);
  } else {
    await b2.send(new PutObjectCommand({ Bucket, Key: storagePath, Body: bytes, ContentType: "application/octet-stream" }));
    const head = await b2.send(new HeadObjectCommand({ Bucket, Key: storagePath }));
    if (Number(head.ContentLength) !== bytes.length) throw new Error("розмір у хмарі не збігається");
  }
  const { error: insertError } = await supabase.from("photos").insert({
    class_id: classId,
    storage_path: storagePath,
    filename,
    file_type: isJpeg ? "jpeg" : ext,
    category,
    storage_backend: isJpeg ? "supabase" : "b2",
  });
  if (insertError) throw insertError;

  const dest = path.join(DROP, classId, categoryDir, "_ingested", filename);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(file, dest);
  log(`✓ ${filename} -> ${classId}/${category}`);
}

for (const classId of fs.readdirSync(DROP)) {
  const classDir = path.join(DROP, classId);
  if (!fs.statSync(classDir).isDirectory()) continue;
  for (const category of fs.readdirSync(classDir)) {
    const dir = path.join(classDir, category, "_errors");
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      try {
        await retry(classId, category, f);
      } catch (err) {
        log(`✗ ${f}: ${err.message}`);
      }
    }
  }
}
