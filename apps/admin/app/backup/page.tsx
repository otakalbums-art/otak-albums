import { StoragePanel } from "./storage-panel";

/**
 * «Сховище»: чи все перенеслось у Backblaze B2 (оригінали фото щоночі
 * переїжджають туди з Supabase — scripts/move-to-b2.mjs). Раніше тут була
 * заглушка «Бекап-сервер» з вигаданими цифрами.
 */
export default function StoragePage() {
  return (
    <div>
      <h3 className="mb-3 text-[15.5px] font-bold">Сховище</h3>
      <StoragePanel />
    </div>
  );
}
