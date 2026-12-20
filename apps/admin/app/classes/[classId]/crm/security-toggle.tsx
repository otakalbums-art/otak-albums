"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";

/**
 * «Безпека» (0033): коли увімкнено, персональне посилання відкривається лише після того,
 * як людина введе номер телефону дитини з колонки «Номер телефону».
 */
export function SecurityToggle({
  classId,
  initial,
  missingPhones,
}: {
  classId: string;
  initial: boolean;
  missingPhones: number;
}) {
  const [on, setOn] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !on;
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/classes/${classId}/settings`, {
      method: "PATCH",
      body: JSON.stringify({ phoneCheckEnabled: next }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      setError("Не вдалося зберегти — спробуйте ще раз.");
      return;
    }
    setOn(next);
    window.dispatchEvent(new CustomEvent("otak:phone-check", { detail: next }));
  }

  return (
    <div
      className={`mb-4 flex flex-wrap items-center gap-3 rounded-xl border-2 px-3.5 py-3 ${
        on ? "border-ok bg-[#E8F5E3]" : "border-[#E9B949] bg-[#FFF6DF]"
      }`}
    >
      <ShieldCheck className={`h-6 w-6 flex-shrink-0 ${on ? "text-ok" : "text-[#B7861A]"}`} />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-extrabold">Безпека {on ? "— увімкнено" : "— вимкнено"}</div>
        <div className="text-[12px] text-ink-soft">
          {on
            ? "Персональне посилання відкривається лише після введення номера телефону з колонки «Номер телефону»."
            : "Увімкніть, щоб за персональним посиланням не могли зайти чужі люди: платформа попросить номер телефону."}
          {on && missingPhones > 0 && (
            <b className="text-warn">
              {" "}
              Без номера: {missingPhones} — вони поки заходять без перевірки.
            </b>
          )}
        </div>
        {error && <div className="mt-1 text-[12px] font-semibold text-warn">{error}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Безпека: перевірка номера телефону"
        disabled={saving}
        onClick={toggle}
        className={`relative h-7 w-12 flex-shrink-0 rounded-full transition ${on ? "bg-ok" : "bg-line"} ${saving ? "opacity-60" : ""}`}
      >
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}
