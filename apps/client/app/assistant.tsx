"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, Sparkles, X } from "lucide-react";

/**
 * Помічник у кабінеті батьків/учнів: веде через 4 кроки — галерея (сердечка),
 * фото в альбом, анкета, підтвердження. Можна вимкнути й увімкнути знову
 * (кнопка «Помічник» унизу ліворуч). Стан — у браузері (localStorage) для
 * кожної дитини окремо. Прогрес — легкий /api/assistant; сторінки
 * повідомляють про зміни подією "otak:progress".
 */

type Progress = {
  studentId: string;
  senior: boolean;
  galleryEnabled: boolean;
  editingEnabled: boolean;
  favorites: number;
  slots: { id: string; label: string; need: number; have: number }[];
  questionsTotal: number;
  questionsAnswered: number;
  confirmedAt: string | null;
};

type Prefs = { off: boolean; welcomed: boolean; collapsed: boolean; galleryDone: boolean; offHintSeen: boolean };
const DEFAULT_PREFS: Prefs = { off: false, welcomed: false, collapsed: false, galleryDone: false, offHintSeen: false };

type StepKey = "gallery" | "photos" | "questions" | "confirm";

function readPrefs(id: string): Prefs {
  try {
    const raw = localStorage.getItem(`otak-assistant:${id}`);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}
function writePrefs(id: string, p: Prefs) {
  try {
    localStorage.setItem(`otak-assistant:${id}`, JSON.stringify(p));
  } catch {}
}

/** Прокрутити до елемента й ненадовго підсвітити його фіолетовою рамкою. */
function spotlight(id: string) {
  const el = document.getElementById(id);
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("otak-spotlight");
  setTimeout(() => el.classList.remove("otak-spotlight"), 3200);
  return true;
}

/** Перейти на сторінку й підсвітити елемент (після завантаження сторінки). */
function goAndSpotlight(pathname: string, page: string, id: string) {
  if (pathname === page && spotlight(id)) return;
  try {
    sessionStorage.setItem("otak-assistant-spotlight", id);
  } catch {}
  if (pathname !== page) window.location.href = page;
}

export function Assistant() {
  const pathname = usePathname();
  const hidden = pathname.startsWith("/login") || pathname.startsWith("/link-invalid") || pathname.startsWith("/mom-link");
  const [data, setData] = useState<Progress | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [showOffHint, setShowOffHint] = useState(false);
  // Привітання чекає, поки закриють інші вікна (напр. пропозицію розширити альбом).
  const [otherModal, setOtherModal] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const load = useCallback(() => {
    fetch("/api/assistant", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Progress | null) => {
        if (!d) return;
        setData(d);
        setPrefs(readPrefs(d.studentId));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (hidden) return;
    load();
    const onProgress = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(load, 600);
    };
    window.addEventListener("otak:progress", onProgress);
    window.addEventListener("focus", onProgress);
    return () => {
      window.removeEventListener("otak:progress", onProgress);
      window.removeEventListener("focus", onProgress);
      clearTimeout(timer.current);
    };
  }, [hidden, load, pathname]);

  // Підсвітка після переходу з іншої сторінки: чекаємо, поки елемент з'явиться.
  useEffect(() => {
    if (hidden) return;
    let id: string | null = null;
    try {
      id = sessionStorage.getItem("otak-assistant-spotlight");
    } catch {}
    if (!id) return;
    let tries = 0;
    const iv = setInterval(() => {
      tries++;
      if (spotlight(id!) || tries > 40) {
        clearInterval(iv);
        try {
          sessionStorage.removeItem("otak-assistant-spotlight");
        } catch {}
      }
    }, 250);
    return () => clearInterval(iv);
  }, [hidden, pathname]);

  useEffect(() => {
    if (hidden) return;
    const check = () => setOtherModal(!!document.querySelector("[data-upsell-popup]"));
    const first = setTimeout(check, 1200);
    const iv = setInterval(check, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(iv);
    };
  }, [hidden]);

  if (hidden || !data) return null;
  // Редагування закрите (передано в роботу або вимкнене фотографом) — допомагати нема з чим.
  if (!data.editingEnabled || !data.galleryEnabled) return null;

  const update = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    writePrefs(data.studentId, next);
  };

  const s = data.senior;
  // 9–11 класи — до самого учня на «ти»; садочки й 4-ті — до батьків на «ви».
  const t = (ty: string, vy: string) => (s ? ty : vy);
  const missing = data.slots.filter((x) => x.have < x.need);
  const photosDone = data.slots.length > 0 && missing.length === 0;

  const steps: { key: StepKey; title: string; done: boolean; intro: string }[] = [];
  steps.push({
    key: "gallery",
    title: t("Переглянь галерею", "Перегляньте галерею"),
    intro: t("і познач сердечком фото, що сподобались", "і позначте сердечком фото, що сподобались"),
    done: prefs.galleryDone || data.favorites > 0 || photosDone || !!data.confirmedAt,
  });
  if (data.slots.length > 0)
    steps.push({ key: "photos", title: t("Обери фото", "Оберіть фото"), intro: "для кожного місця в альбомі", done: photosDone });
  if (data.questionsTotal > 0)
    steps.push({
      key: "questions",
      title: t("Заповни анкету", "Заповніть анкету"),
      intro: "— кілька коротких відповідей",
      done: data.questionsAnswered >= data.questionsTotal,
    });
  if (data.slots.length > 0)
    steps.push({
      key: "confirm",
      title: t("Підтвердь вибір", "Підтвердіть вибір"),
      intro: "— і альбом піде в роботу",
      done: !!data.confirmedAt,
    });

  const currentIndex = steps.findIndex((x) => !x.done);
  const current = currentIndex >= 0 ? steps[currentIndex] : null;

  // ——— Вимкнено: лише кнопка «Помічник» (і разова підказка, де її шукати).
  if (prefs.off) {
    return (
      <>
        {showOffHint && (
          <div
            className="fixed inset-x-3 z-40 mx-auto flex max-w-md items-center gap-3 rounded-xl bg-purple-deep px-3.5 py-3 text-[12.5px] leading-snug text-white shadow-card sm:left-4 sm:right-auto"
            style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 84px)" }}
          >
            <span className="flex-1">
              Помічника вимкнено. {t("Увімкнути його знову можна", "Увімкнути знову можна")} кнопкою «Помічник» внизу ліворуч.
            </span>
            <button
              onClick={() => {
                setShowOffHint(false);
                update({ offHintSeen: true });
              }}
              className="flex-shrink-0 px-1 py-2 font-bold text-purple-soft"
            >
              Гаразд
            </button>
          </div>
        )}
        <button
          onClick={() => {
            setShowOffHint(false);
            update({ off: false, collapsed: false, welcomed: true });
          }}
          aria-label="Увімкнути помічника"
          className="fixed left-4 z-30 flex h-12 items-center gap-2 rounded-full bg-purple pl-1.5 pr-4 text-[13px] font-bold text-white shadow-[0_8px_22px_-8px_rgba(46,3,66,0.6)] transition-transform active:scale-95"
          style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 20px)" }}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
            <Sparkles className="h-[18px] w-[18px]" />
          </span>
          Помічник
        </button>
      </>
    );
  }

  const turnOff = () => {
    update({ off: true, welcomed: true });
    if (!prefs.offHintSeen) setShowOffHint(true);
  };

  // ——— Перший вхід: привітання з усіма кроками.
  if (!prefs.welcomed) {
    if (otherModal) return null;
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-purple-deep/45 p-3 sm:items-center" onClick={() => update({ welcomed: true })}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Помічник"
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-[18px] bg-card p-5 shadow-[0_18px_40px_-12px_rgba(20,20,30,0.35)]"
        >
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-purple-pale">
              <Sparkles className="h-6 w-6 text-purple" />
            </span>
            <div className="flex-1">
              <div className="text-[17px] font-extrabold text-purple-deep">Привіт! Я помічник</div>
              <div className="text-[12.5px] text-ink-soft">
                {t("Проведу тебе", "Проведу вас")} через усе за {steps.length} {steps.length === 1 ? "крок" : "кроки"}
              </div>
            </div>
            <button onClick={() => update({ welcomed: true })} aria-label="Закрити" className="flex h-11 w-11 items-center justify-center text-ink-soft hover:text-ink">
              <X className="h-[18px] w-[18px]" />
            </button>
          </div>
          <ol className="mb-4 space-y-2.5">
            {steps.map((st, i) => (
              <li key={st.key} className="flex items-center gap-2.5 text-[13.5px] leading-snug">
                <span
                  className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${
                    st.done ? "bg-ok text-white" : i === currentIndex ? "bg-purple text-white" : "bg-purple-pale text-purple"
                  }`}
                >
                  {st.done ? "✓" : i + 1}
                </span>
                <span>
                  <b>{st.title}</b> {st.intro}
                </span>
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <button
              onClick={() => {
                update({ welcomed: true, collapsed: false });
                if (current) act(current.key);
              }}
              className="h-12 flex-1 rounded-xl bg-purple text-[14px] font-bold text-white hover:bg-purple-deep"
            >
              Почнімо
            </button>
            <button onClick={turnOff} className="h-12 rounded-xl border border-line px-4 text-[13px] font-semibold text-ink hover:bg-page">
              {s ? "Я сам(а)" : "Ми самі"}
            </button>
          </div>
          <p className="mt-3 text-center text-[11.5px] text-ink-soft">Помічника можна вимкнути й увімкнути будь-коли</p>
        </div>
      </div>
    );
  }

  function act(key: StepKey) {
    if (!data) return;
    if (key === "gallery") {
      if (pathname !== "/gallery") window.location.href = "/gallery";
      return;
    }
    if (key === "photos") {
      const next = data.slots.find((x) => x.have < x.need);
      if (next) goAndSpotlight(pathname, "/album", `slot-${next.id}`);
      return;
    }
    if (key === "questions") return goAndSpotlight(pathname, "/album", "anketa");
    if (key === "confirm") return goAndSpotlight(pathname, "/album", "confirm-selection");
  }

  // ——— Згорнуто: маленька кнопка з номером кроку.
  if (prefs.collapsed) {
    return (
      <button
        onClick={() => update({ collapsed: false })}
        aria-label="Розгорнути помічника"
        className="fixed left-4 z-30 flex h-12 items-center gap-2 rounded-full bg-purple pl-1.5 pr-4 text-[12.5px] font-bold text-white shadow-[0_8px_22px_-8px_rgba(46,3,66,0.6)]"
        style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 20px)" }}
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
          <Sparkles className="h-[18px] w-[18px]" />
        </span>
        {current ? `Крок ${currentIndex + 1} з ${steps.length}` : "Готово"}
      </button>
    );
  }

  // ——— Панель поточного кроку.
  let body: React.ReactNode = null;
  let action: { label: string; run: () => void } | null = null;
  if (!current) {
    body = (
      <>
        Вибір підтверджено — дякуємо! Протягом 24 годин ще можна щось змінити, потім альбом піде в роботу.
      </>
    );
  } else if (current.key === "gallery") {
    body = t(
      "Позначай сердечком фото, що сподобались, — потім їх легко знайти у вкладці «Обране», коли обиратимеш фото для альбому.",
      "Позначайте сердечком фото, що сподобались, — потім їх легко знайти у вкладці «Обране», коли обиратимете фото для альбому."
    );
    action =
      pathname === "/gallery"
        ? {
            label: "Далі: обрати фото",
            run: () => {
              update({ galleryDone: true });
              act(data.slots.length ? "photos" : "questions");
            },
          }
        : { label: "Перейти до галереї", run: () => act("gallery") };
  } else if (current.key === "photos") {
    body = (
      <>
        Залишилось заповнити:{" "}
        {missing.map((m, i) => (
          <span key={m.id}>
            <b>
              {m.label}
              {m.need > 1 ? ` (${m.need - m.have})` : ""}
            </b>
            {i < missing.length - 1 ? ", " : ""}
          </span>
        ))}
        . {t("Натисни на підсвічене місце й обери фото.", "Натисніть на підсвічене місце й оберіть фото.")}
      </>
    );
    action = { label: "Показати наступне місце", run: () => act("photos") };
  } else if (current.key === "questions") {
    body = (
      <>
        Відповіді: <b>{data.questionsAnswered}</b> з {data.questionsTotal}.{" "}
        {t("Заповни поля й натисни «Зберегти».", "Заповніть поля й натисніть «Зберегти».")}
      </>
    );
    action = { label: "Показати анкету", run: () => act("questions") };
  } else {
    body = t(
      "Усе заповнено! Перевір вибір і натисни «Підтвердити вибір». Ще 24 години після цього можна щось змінити.",
      "Усе заповнено! Перевірте вибір і натисніть «Підтвердити вибір». Ще 24 години після цього можна щось змінити."
    );
    action = { label: "Показати кнопку", run: () => act("confirm") };
  }

  return (
    <>
      {/* Місце під панеллю, щоб вона не закривала кінець сторінки. */}
      <div aria-hidden className="h-48" />
      <div
        className="fixed inset-x-3 z-40 mx-auto max-w-md rounded-[18px] border border-line bg-card p-3.5 shadow-[0_14px_34px_-12px_rgba(20,20,30,0.3)] sm:left-4 sm:right-auto sm:mx-0 sm:w-[380px]"
        style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 14px)" }}
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-purple-pale">
            <Sparkles className="h-[18px] w-[18px] text-purple" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
              {current ? `Крок ${currentIndex + 1} з ${steps.length}` : "Готово"}
            </div>
            <div className="truncate text-[14px] font-bold text-purple-deep">{current ? current.title : "Альбом сформовано"}</div>
          </div>
          <button
            onClick={() => update({ collapsed: true })}
            aria-label="Згорнути помічника"
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-page hover:text-ink"
          >
            <ChevronDown className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div className="mt-2.5 grid gap-1" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
          {steps.map((st, i) => (
            <span
              key={st.key}
              className={`h-[5px] rounded-full ${st.done ? "bg-ok" : i === currentIndex ? "bg-purple" : "bg-line"}`}
            />
          ))}
        </div>
        <p className="mt-2.5 text-[12.5px] leading-snug text-ink">{body}</p>
        <div className="mt-3 flex items-center gap-2">
          {action && (
            <button
              onClick={action.run}
              className="h-11 flex-1 rounded-xl bg-purple px-3 text-[13.5px] font-bold text-white hover:bg-purple-deep"
            >
              {action.label}
            </button>
          )}
          <button
            onClick={turnOff}
            className={`h-11 rounded-xl border border-line px-3 text-[12.5px] font-semibold text-ink hover:bg-page ${action ? "" : "flex-1"}`}
          >
            Вимкнути
          </button>
        </div>
      </div>
    </>
  );
}
