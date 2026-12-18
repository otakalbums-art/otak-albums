"use client";

import { useState } from "react";
import { Button } from "@otak/ui";

/** Форма виправлення прізвища та імені в картці дитини. onSave повертає текст помилки або null. */
export function NameEditor({
  firstName,
  lastName,
  onSave,
  onClose,
}: {
  firstName: string;
  lastName: string;
  onSave: (next: { firstName: string; lastName: string }) => Promise<string | null>;
  onClose: () => void;
}) {
  const [last, setLast] = useState(lastName);
  const [first, setFirst] = useState(firstName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input =
    "w-full rounded-[9px] border border-line bg-page px-3 py-2 text-[16px] outline-none focus:border-purple focus:bg-white sm:text-[14px]";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const err = await onSave({ firstName: first, lastName: last });
    setSaving(false);
    if (err) setError(err);
    else {
      window.dispatchEvent(new Event("otak:name-changed")); // шапка сайту (site-nav.tsx)
      onClose();
    }
  }

  return (
    <form onSubmit={submit} className="mb-4 rounded-[12px] border border-line p-3">
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[12px] font-semibold text-ink-soft">Прізвище</span>
          <input autoFocus value={last} maxLength={60} onChange={(e) => setLast(e.target.value)} className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-semibold text-ink-soft">Ім&apos;я</span>
          <input value={first} maxLength={60} onChange={(e) => setFirst(e.target.value)} className={input} />
        </label>
      </div>
      <p className="mt-2 text-[11.5px] text-ink-soft">
        Перевірте написання: ці дані підуть в альбом. Якщо входите за посиланням класу, далі вводьте вже нове прізвище та
        ім&apos;я.
      </p>
      {error && <p className="mt-2 text-[12.5px] font-semibold text-warn">{error}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" className="w-auto" onClick={onClose} disabled={saving}>
          Скасувати
        </Button>
        <Button type="submit" size="sm" className="w-auto" disabled={saving || !last.trim() || !first.trim()}>
          {saving ? "Зберігаємо…" : "Зберегти"}
        </Button>
      </div>
    </form>
  );
}
