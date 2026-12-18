"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { UserRound } from "lucide-react";

const LINKS = [
  { href: "/gallery", label: "Галерея" },
  { href: "/cabinet", label: "Кабінет" },
  { href: "/album", label: "Сформувати альбом" },
];

/**
 * Постійна навігація між розділами учнівського сайту — до цього єдиним
 * способом перейти між галереєю/кабінетом/альбомом були розкидані по
 * сторінках посилання (напр. лише з галереї на решту, а назад — ніяк),
 * і кнопка "Назад" браузера була фактично єдиним шляхом. Ховається на
 * /login* (там ще немає сесії, нема куди вести) — умова на pathname, бо
 * root layout.tsx серверний і не знає стан авторизації напряму.
 */
export function SiteNav() {
  const pathname = usePathname();
  const hidden = pathname.startsWith("/login") || pathname.startsWith("/link-invalid") || pathname.startsWith("/mom-link");
  const [me, setMe] = useState<{ name: string; classTitle: string } | null>(null);

  // ПІБ дитини/учня над вкладками; оновлюється й після виправлення імені в кабінеті.
  useEffect(() => {
    if (hidden) return;
    const load = () =>
      fetch("/api/me", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setMe(d?.name ? d : null))
        .catch(() => {});
    load();
    window.addEventListener("otak:name-changed", load);
    return () => window.removeEventListener("otak:name-changed", load);
  }, [hidden]);

  if (hidden) return null;

  return (
    <>
    {me && (
      <div className="mb-3 flex items-center gap-2.5 rounded-[12px] border border-line bg-white px-3.5 py-2.5">
        <UserRound className="h-5 w-5 flex-shrink-0 text-purple" />
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold text-ink">{me.name}</div>
          <div className="truncate text-[12px] text-ink-soft">{me.classTitle}</div>
        </div>
      </div>
    )}
    <nav className="mb-5 flex flex-wrap gap-1.5 border-b border-line pb-3.5">
      {LINKS.map((l) => (
        <a
          key={l.href}
          href={l.href}
          className={`rounded-full px-3.5 py-2 text-[12.5px] font-semibold transition-colors ${
            pathname === l.href ? "bg-purple-pale text-purple-deep" : "text-ink-soft hover:bg-page"
          }`}
        >
          {l.label}
        </a>
      ))}
    </nav>
    </>
  );
}
