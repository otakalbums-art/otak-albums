"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Loader2, Trash2 } from "lucide-react";
import { Toggle } from "@otak/ui";

const btn =
  "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line bg-page px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors disabled:opacity-50";

/** Перемикач "батьки можуть редагувати свої дані" для класу/групи. */
type ParentFlag = "parentEditingEnabled" | "parentGalleryEnabled" | "parentDownloadEnabled" | "parentChildPhotosEnabled";

const FLAG_INFO: Record<ParentFlag, { label: string; hint: string }> = {
  parentEditingEnabled: {
    label: "Редагування батьками",
    hint: "Час зйомки, анкета, вибір фото у місця альбому й «Підтвердити відбір»",
  },
  parentGalleryEnabled: {
    label: "Перегляд фото",
    hint: "Галерея й «Обране» для батьків. Вимкнено — фото приховані, нічого не видаляється",
  },
  parentDownloadEnabled: {
    label: "Завантаження JPEG",
    hint: "Кнопка ⤓ на фото й ZIP вибраних у галереї батьків",
  },
  parentChildPhotosEnabled: {
    label: "Фото моєї дитини",
    hint: "Вкладка «Фото моєї дитини» (пошук за обличчям) у виборі фото для альбому. На галерею не впливає",
  },
};

/** Перемикач доступу батьків для класу/групи (classes.parent_*_enabled). */
export function ParentFlagToggle({ classId, flag, enabled }: { classId: string; flag: ParentFlag; enabled: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const info = FLAG_INFO[flag];

  async function change(next: boolean) {
    setValue(next);
    setBusy(true);
    const res = await fetch(`/api/classes/${classId}/settings`, {
      method: "PATCH",
      body: JSON.stringify({ [flag]: next }),
    });
    setBusy(false);
    if (!res.ok) {
      setValue(!next);
      alert(`Не вдалося змінити: ${info.label}`);
      return;
    }
    router.refresh();
  }

  return (
    <span className="inline-flex items-center gap-1.5" title={info.hint}>
      <Toggle checked={value} onChange={change} disabled={busy} aria-label={info.label} />
      <span className="text-[10.5px] text-ink-soft">{value ? "Відкрито" : "Закрито"}</span>
    </span>
  );
}

/** Архівувати / повернути з архіву / видалити остаточно — для одного рядка класу. */
export function ClassRowActions({
  classId,
  classLabel,
  photoCount,
  archived,
}: {
  classId: string;
  classLabel: string;
  photoCount: number;
  archived: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"archive" | "delete" | null>(null);

  async function toggleArchive() {
    const question = archived
      ? `Повернути клас «${classLabel}» з архіву? Учні знову зможуть заходити за посиланням.`
      : `Перенести клас «${classLabel}» в архів?\n\nУчні й посилання для мам перестануть працювати, але всі дані (учні, фото, CRM) збережуться. Клас можна буде повернути.`;
    if (!confirm(question)) return;

    setBusy("archive");
    const res = await fetch(`/api/classes/${classId}`, { method: "PATCH", body: JSON.stringify({ archived: !archived }) });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return alert(data.error ?? "Не вдалося змінити статус класу");
    router.refresh();
  }

  async function handleDelete() {
    const typed = prompt(
      `Видалити клас «${classLabel}» ОСТАТОЧНО?\n\n` +
        `Буде видалено всіх учнів, ${photoCount} фото (разом з файлами), CRM-дані й посилання для мам. Це не можна скасувати.\n\n` +
        `Щоб підтвердити, введіть назву класу: ${classLabel}`
    );
    if (typed === null) return;
    if (typed.trim() !== classLabel.trim()) return alert("Назва не збігається — клас не видалено.");

    setBusy("delete");
    const res = await fetch(`/api/classes/${classId}`, { method: "DELETE", body: JSON.stringify({ confirmName: typed }) });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return alert(data.error ?? "Не вдалося видалити клас");
    router.refresh();
  }

  return (
    <>
      <button onClick={toggleArchive} disabled={busy !== null} className={`${btn} text-ink hover:border-purple hover:text-purple`}>
        {busy === "archive" ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : archived ? (
          <ArchiveRestore className="h-3.5 w-3.5" />
        ) : (
          <Archive className="h-3.5 w-3.5" />
        )}
        {archived ? "Повернути з архіву" : "В архів"}
      </button>
      <button onClick={handleDelete} disabled={busy !== null} className={`${btn} text-warn hover:border-warn`}>
        {busy === "delete" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
        Видалити
      </button>
    </>
  );
}
