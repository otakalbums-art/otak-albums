"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";

/** Пошук класу за назвою закладу чи класу — оновлює ?q= в адресі (з невеликою затримкою на набір). */
export function ClassSearch({ initial }: { initial: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(initial);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (value.trim()) next.set("q", value.trim());
      else next.delete("q");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <label className="relative block w-full sm:w-[260px]">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Пошук: заклад або клас"
        aria-label="Пошук класу"
        className="w-full rounded-full border border-line bg-card py-1 pl-8 pr-7 text-[16px] outline-none focus:border-purple sm:text-[12.5px]"
      />
      {value && (
        <button
          type="button"
          onClick={() => setValue("")}
          aria-label="Очистити пошук"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </label>
  );
}
