"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Card } from "@otak/ui";
import { Check, Lock } from "lucide-react";
import type { Question } from "@otak/supabase/cabinet";
import { redirectToLogin } from "@/lib/session-redirect";

/**
 * Анкета дитини («Моя мрія», «Ким хочу стати»…) — питання класу з адмінки.
 * Раніше була в кабінеті; там лишилось посилання сюди (/album#anketa).
 */
export function Questionnaire({ onBlankCount }: { onBlankCount?: (n: number) => void }) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [canEdit, setCanEdit] = useState(true);
  // Збережене на сервері: скільки відповідей порожні, питає вікно підтвердження вибору.
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [senior, setSenior] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/questionnaire", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) return redirectToLogin();
        if (!r.ok) throw new Error();
        const data = await r.json();
        setQuestions(data.questions ?? []);
        setDrafts(data.answers ?? {});
        setSaved(data.answers ?? {});
        setSenior(data.senior === true);
        setCanEdit(data.editingEnabled !== false);
      })
      .catch(() => setLoadFailed(true));
  }, []);

  useEffect(() => {
    onBlankCount?.(questions.filter((q) => !(saved[q.key] ?? "").trim()).length);
  }, [questions, saved, onBlankCount]);

  // Анкета з'являється після завантаження, тож до #anketa прокручуємо самі.
  useEffect(() => {
    if (questions.length && window.location.hash === "#anketa") anchor.current?.scrollIntoView({ behavior: "smooth" });
  }, [questions.length]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setState("saving");
    const sent = drafts;
    try {
      const res = await fetch("/api/cabinet", { method: "PUT", body: JSON.stringify({ answers: sent }) });
      if (res.status === 401) return redirectToLogin();
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error);
      }
      setSaved(sent);
      setState("saved");
      window.dispatchEvent(new Event("otak:progress")); // помічник (app/assistant.tsx)
      setDirty(false);
    } catch (err) {
      setError((err instanceof Error && err.message) || "Не вдалося зберегти. Спробуйте ще раз.");
      setState("idle");
    }
  }

  if (loadFailed) {
    return <p className="mt-6 text-[12.5px] text-warn">Не вдалося завантажити анкету — оновіть сторінку.</p>;
  }
  if (!questions.length) return null;

  return (
    <div id="anketa" ref={anchor} className="mt-6 scroll-mt-4">
      <Card title="Анкета" menu={false}>
        <p className="mb-4 text-[12.5px] text-ink-soft">
          Ці відповіді підуть на {senior ? "вашу сторінку" : "сторінку дитини"} в альбомі.
        </p>
        {!canEdit && (
          <p className="mb-4 flex items-start gap-2 rounded-[10px] bg-purple-pale p-3 text-xs text-purple-deep">
            <Lock className="mt-px h-3.5 w-3.5 flex-shrink-0" />
            Редагування закрите. Якщо щось треба виправити, напишіть фотографу.
          </p>
        )}
        <form onSubmit={save} className="flex flex-col gap-3">
          {questions.map((q) => {
            const value = drafts[q.key] ?? "";
            const length = value.trim().length;
            const over = !!q.maxLength && length > q.maxLength;
            return (
            <label key={q.key} className="block">
              <span className="mb-1 flex items-baseline justify-between gap-2 text-[12px] font-semibold text-ink-soft">
                {q.label}
                {q.maxLength && canEdit && (
                  <span className={`text-[11px] font-normal ${over ? "font-semibold text-warn" : ""}`}>
                    {length}/{q.maxLength}
                  </span>
                )}
              </span>
              <textarea
                value={drafts[q.key] ?? ""}
                disabled={!canEdit || state === "saving"}
                onChange={(e) => {
                  setDrafts((prev) => ({ ...prev, [q.key]: e.target.value }));
                  setDirty(true);
                  setState("idle");
                }}
                rows={q.maxLength && q.maxLength <= 30 ? 1 : 2}
                // Уже довшу відповідь (до появи обмеження) можна лише скорочувати.
                maxLength={Math.max(q.maxLength ?? 1000, value.length)}
                className={`w-full resize-none rounded-[9px] border bg-page px-3 py-2 text-[16px] outline-none focus:bg-white disabled:opacity-70 sm:text-[14px] ${
                  over ? "border-warn" : "border-line focus:border-purple"
                }`}
              />
              {over && canEdit && (
                <span className="mt-1 block text-[11.5px] font-semibold text-warn">
                  Скоротіть до {q.maxLength} символів, щоб відповідь вмістилась в альбомі.
                </span>
              )}
            </label>
            );
          })}
          {error && <p className="text-[12.5px] font-semibold text-warn">{error}</p>}
          {canEdit && (
            <Button type="submit" disabled={state === "saving" || !dirty || questions.some((q) => !!q.maxLength && (drafts[q.key] ?? "").trim().length > q.maxLength && (drafts[q.key] ?? "") !== (saved[q.key] ?? ""))} className="sm:w-auto">
              {state === "saving" ? (
                "Зберігаємо…"
              ) : state === "saved" ? (
                <>
                  <Check className="h-4 w-4" /> Збережено
                </>
              ) : (
                "Зберегти анкету"
              )}
            </Button>
          )}
        </form>
      </Card>
    </div>
  );
}
