"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Toggle } from "@otak/ui";

/** Перемикач «Завершили відбір = оплачено» у картці «Фінанси». */
export function ConfirmedAsPaidToggle({ initial }: { initial: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function change(next: boolean) {
    setOn(next);
    setError(null);
    const res = await fetch("/api/finance-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmedAsPaid: next }),
    });
    if (!res.ok) {
      setOn(!next);
      setError((await res.json().catch(() => null))?.error ?? "Не вдалося зберегти");
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <label className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-soft">
      <Toggle checked={on} onChange={change} disabled={pending} aria-label="Завершили відбір = оплачено" />
      Завершили відбір = оплачено
      {error && <span className="text-red-600">{error}</span>}
    </label>
  );
}
