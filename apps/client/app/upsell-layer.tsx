"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { CheckCircle2, Sparkles, X } from "lucide-react";

type Offer = { id: string; name: string; description: string | null; price: number; imageUrl: string | null };
type Upsell = {
  showAfter: string | null;
  offers: Offer[];
  currentVariantId: string | null;
  editingEnabled: boolean;
  studentId?: string;
  /** 9–11 клас: звертаємось до самого учня. */
  senior?: boolean;
};

const MAX_POPUP_OPENS = 3;

/**
 * Пропозиція розширити альбом (варіанти з «Пропонувати батькам», 0022):
 *  - спливне вікно — на перших 3 відкриттях кабінету (відкриття = нова
 *    вкладка/сесія браузера), лише через 1 год після завершення зйомки групи;
 *  - акуратна панелька вгорі — висить постійно, поки її не закрили хрестиком
 *    (тоді більше не з'являється на цьому пристрої).
 * Нічого не показуємо, якщо варіант уже обрано або зміни закриті фотографом.
 */
export function UpsellLayer() {
  const pathname = usePathname();
  const hidden = pathname.startsWith("/login") || pathname.startsWith("/link-invalid") || pathname.startsWith("/mom-link");
  const [data, setData] = useState<Upsell | null>(null);
  const [popup, setPopup] = useState(false);
  const [bannerClosed, setBannerClosed] = useState(true);
  const [ordering, setOrdering] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/upsell")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Upsell | null) => setData(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (hidden) return;
    load();
    const onChange = () => load();
    window.addEventListener("otak:variant-changed", onChange);
    return () => window.removeEventListener("otak:variant-changed", onChange);
  }, [hidden, load]);

  const active =
    !!data &&
    data.offers.length > 0 &&
    !data.currentVariantId &&
    data.editingEnabled &&
    !!data.showAfter &&
    Date.now() >= new Date(data.showAfter).getTime();

  useEffect(() => {
    if (!active || !data?.studentId) return;
    const id = data.studentId;
    setBannerClosed(localStorage.getItem(`otak_upsell_banner_closed_${id}`) === "1");
    // Одне «відкриття платформи» = одна сесія вкладки: рахуємо лише раз.
    const sessionKey = `otak_upsell_counted_${id}`;
    const countKey = `otak_upsell_opens_${id}`;
    if (sessionStorage.getItem(sessionKey)) return;
    sessionStorage.setItem(sessionKey, "1");
    const opens = Number(localStorage.getItem(countKey) ?? "0") + 1;
    localStorage.setItem(countKey, String(opens));
    if (opens <= MAX_POPUP_OPENS) setPopup(true);
  }, [active, data?.studentId]);

  async function order(offer: Offer) {
    setOrdering(offer.id);
    setError(null);
    const res = await fetch("/api/album-variant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId: offer.id }),
    });
    const body = await res.json().catch(() => ({}));
    setOrdering(null);
    if (!res.ok) {
      setError(body.error ?? "Не вдалося оформити — спробуйте ще раз");
      return;
    }
    setPopup(false);
    setDone(offer.name);
    window.dispatchEvent(new Event("otak:variant-changed"));
  }

  function closeBanner() {
    if (data?.studentId) localStorage.setItem(`otak_upsell_banner_closed_${data.studentId}`, "1");
    setBannerClosed(true);
  }

  if (hidden) return null;

  if (done) {
    return (
      <div className="mb-4 flex items-center gap-2.5 rounded-xl bg-[#E7F7EE] px-4 py-3 text-[13px] font-semibold text-ok">
        <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
        <span className="flex-1">
          «{done}» додано до замовлення. Оберіть фото для нових місць у розділі{" "}
          <a href="/album" className="underline">
            «Сформувати альбом»
          </a>{" "}
          й підтвердьте вибір.
        </span>
        <button onClick={() => setDone(null)} aria-label="Закрити" className="rounded-full p-1 hover:bg-white/60">
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  if (!active || !data) return null;
  const first = data.offers[0];

  return (
    <>
      {!bannerClosed && (
        <div className="mb-4 flex items-center gap-3 rounded-xl bg-gradient-to-r from-purple-deep to-purple px-4 py-2.5 text-white shadow-card">
          <Sparkles className="h-4 w-4 flex-shrink-0 text-[#FFD66B]" />
          <div className="min-w-0 flex-1 text-[12.5px] leading-snug">
            <span className="font-bold">{first.name}</span>
            <span className="opacity-85"> — {data.senior ? "більше ваших фото" : "більше фото вашої дитини"} в альбомі, лише +{first.price} ₴</span>
          </div>
          <button
            onClick={() => setPopup(true)}
            className="flex-shrink-0 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-bold text-purple-deep hover:bg-purple-pale"
          >
            Детальніше
          </button>
          <button onClick={closeBanner} aria-label="Закрити" className="flex-shrink-0 rounded-full p-1 opacity-80 hover:bg-white/15 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {popup && (
        <div data-upsell-popup className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4" onClick={() => setPopup(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] w-full max-w-[440px] overflow-y-auto rounded-2xl bg-card shadow-card"
          >
            <button
              onClick={() => setPopup(false)}
              aria-label="Закрити"
              className="absolute right-3 top-3 z-10 rounded-full bg-white/90 p-1.5 text-ink shadow hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
            {data.offers.map((offer, i) => (
              <div key={offer.id} className={i > 0 ? "border-t border-line" : ""}>
                {offer.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- підписаний URL зі Storage
                  <img src={offer.imageUrl} alt="" className="block max-h-[300px] w-full object-cover" />
                ) : (
                  <div className="flex h-[120px] items-center justify-center bg-gradient-to-br from-purple-deep to-purple">
                    <Sparkles className="h-10 w-10 text-[#FFD66B]" />
                  </div>
                )}
                <div className="p-5">
                  <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-purple">Спеціальна пропозиція</div>
                  <h3 className="mb-1.5 text-lg font-bold leading-tight">{offer.name}</h3>
                  {offer.description && <p className="mb-3 whitespace-pre-line text-[13px] text-ink-soft">{offer.description}</p>}
                  <div className="mb-4 text-[22px] font-extrabold text-purple-deep">+{offer.price} ₴</div>
                  <button
                    onClick={() => order(offer)}
                    disabled={!!ordering}
                    className="w-full rounded-xl bg-purple py-3 text-[14px] font-bold text-white hover:bg-purple-deep disabled:opacity-60"
                  >
                    {ordering === offer.id ? "Оформлюємо…" : "Замовити"}
                  </button>
                </div>
              </div>
            ))}
            {error && <p className="px-5 pb-2 text-[12px] text-warn">{error}</p>}
            <button onClick={() => setPopup(false)} className="block w-full pb-4 text-center text-[12.5px] font-semibold text-ink-soft hover:text-ink">
              Не зараз
            </button>
          </div>
        </div>
      )}
    </>
  );
}
