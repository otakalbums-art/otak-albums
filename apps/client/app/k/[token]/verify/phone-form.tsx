"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Button } from "@otak/ui";
import { ShieldCheck } from "lucide-react";

/** Поле з готовим «+38»: людина вводить номер з 0, як звикла (067 123 45 67). */
function formatLocal(input: string) {
  const d = input.replace(/\D/g, "").slice(0, 10);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean).join(" ");
}

export function PhoneForm({ token, title }: { token: string; title: string }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const digits = phone.replace(/\D/g, "");
  const complete = digits.length === 10 && digits.startsWith("0");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!complete) {
      setError("Номер має починатися з 0 і містити 10 цифр, наприклад 067 123 45 67.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, phone: digits }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Не вдалося увійти. Спробуйте ще раз.");
      router.replace("/gallery");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Сталася помилка");
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-[420px]">
      <Card title={null} menu={false}>
        <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-soft">
          <ShieldCheck className="h-3.5 w-3.5" /> Захищений вхід
        </div>
        <h1 className="mb-1.5 text-2xl font-bold">Підтвердіть номер телефону</h1>
        <p className="mb-5 text-[13.5px] text-ink-soft">
          {title} — введіть номер телефону, який ви залишили фотографу. Так ми знаємо, що за посиланням заходите саме ви.
        </p>
        <form onSubmit={submit}>
          <label htmlFor="phone" className="mb-1.5 block text-[11.5px] font-semibold text-ink-soft">
            Номер телефону
          </label>
          <div className="mb-3.5 flex overflow-hidden rounded-[9px] border-[1.5px] border-line bg-page focus-within:border-purple focus-within:bg-white">
            <span className="flex items-center border-r border-line bg-purple-pale px-3 text-[14px] font-bold text-purple-deep">+38</span>
            <input
              id="phone"
              autoFocus
              required
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={phone}
              onChange={(e) => {
                setPhone(formatLocal(e.target.value));
                setError(null);
              }}
              placeholder="067 123 45 67"
              className="min-w-0 flex-1 bg-transparent px-3 py-[11px] text-[15px] tracking-wide focus:outline-none"
            />
          </div>
          {error && <p className="mb-3 text-[12.5px] text-warn">{error}</p>}
          <Button type="submit" disabled={loading}>
            {loading ? "Перевіряємо…" : "Увійти"}
          </Button>
        </form>
        <div className="mt-4 rounded-[10px] bg-purple-pale p-3.5 text-xs text-ink-soft">
          Не підходить номер? Напишіть фотографу — він перевірить, який номер вказано для вашої дитини.
        </div>
      </Card>
    </div>
  );
}
