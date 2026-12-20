"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";

/**
 * Приховування цілих блоків адмінки (0033, admin_users.hidden_blocks) — у кожного адміна свій
 * набір. Блок лишається тонкою смужкою «… — приховано · Показати», щоб його легко повернути.
 */
type Ctx = { hidden: Set<string>; setHidden: (id: string, hide: boolean) => void };
const HiddenBlocksContext = createContext<Ctx | null>(null);

export function HiddenBlocksProvider({ initial, children }: { initial: string[]; children: ReactNode }) {
  const [hidden, setState] = useState(() => new Set(initial));
  const setHidden = useCallback((id: string, hide: boolean) => {
    setState((prev) => {
      const next = new Set(prev);
      if (hide) next.add(id);
      else next.delete(id);
      fetch("/api/admin-prefs", { method: "PUT", body: JSON.stringify({ hiddenBlocks: [...next] }) }).catch(() => {});
      return next;
    });
  }, []);
  return <HiddenBlocksContext.Provider value={{ hidden, setHidden }}>{children}</HiddenBlocksContext.Provider>;
}

export function HideableBlock({
  id,
  title,
  children,
  className,
  barClassName,
}: {
  id: string;
  title: string;
  children: ReactNode;
  /** Для обгортки в обох станах. */
  className?: string;
  /** Лише для смужки «приховано» (коли відступ задає сам блок, а не обгортка). */
  barClassName?: string;
}) {
  const ctx = useContext(HiddenBlocksContext);
  if (!ctx) return <>{children}</>;
  const isHidden = ctx.hidden.has(id);
  if (isHidden) {
    return (
      <div
        className={`flex items-center justify-between gap-2 rounded-xl border border-dashed border-line px-3.5 py-2 text-[12.5px] text-ink-soft ${className ?? ""} ${barClassName ?? ""}`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <EyeOff className="h-3.5 w-3.5 flex-shrink-0" />
          <span className="truncate">
            <b className="font-semibold">{title}</b> — приховано
          </span>
        </span>
        <button
          type="button"
          onClick={() => ctx.setHidden(id, false)}
          className="flex flex-shrink-0 items-center gap-1 font-semibold text-purple hover:underline"
        >
          <Eye className="h-3.5 w-3.5" /> Показати
        </button>
      </div>
    );
  }
  return (
    <div className={`group/hb relative ${className ?? ""}`}>
      {children}
      <button
        type="button"
        title={`Приховати блок «${title}»`}
        aria-label={`Приховати блок «${title}»`}
        onClick={() => ctx.setHidden(id, true)}
        className="absolute -right-1.5 -top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-card text-ink-soft opacity-60 shadow-sm transition hover:text-purple hover:opacity-100 md:opacity-0 md:group-hover/hb:opacity-100"
      >
        <EyeOff className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
