"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Горизонтальна прокрутка широкої таблиці. Смуга прокрутки «прилипає» до
 * низу екрана (position: sticky), тож видима весь час, поки таблиця на
 * екрані, — не треба гортати до кінця таблиці заради бігунка. Власна смуга
 * таблиці прихована, щоб не було двох. Ширина перераховується при зміні
 * розміру вікна чи таблиці; смуги немає, коли таблиця вміщається.
 */
export function DualScroll({ children, className = "" }: { children: ReactNode; className?: string }) {
  const barRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [overflow, setOverflow] = useState(false);
  const syncing = useRef(false);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const measure = () => {
      setWidth(body.scrollWidth);
      setOverflow(body.scrollWidth > body.clientWidth + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(body);
    if (body.firstElementChild) ro.observe(body.firstElementChild);
    return () => ro.disconnect();
  }, []);

  // Смуга щойно з'явилась — ставимо її в ту саму позицію, що й таблиця.
  useEffect(() => {
    if (overflow && barRef.current && bodyRef.current) barRef.current.scrollLeft = bodyRef.current.scrollLeft;
  }, [overflow]);

  function sync(from: HTMLDivElement | null, to: HTMLDivElement | null) {
    if (!from || !to) return;
    if (syncing.current) {
      syncing.current = false;
      return;
    }
    if (to.scrollLeft === from.scrollLeft) return;
    syncing.current = true;
    to.scrollLeft = from.scrollLeft;
  }

  return (
    <div className={className}>
      <div
        ref={bodyRef}
        onScroll={() => sync(bodyRef.current, barRef.current)}
        className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      <div
        ref={barRef}
        onScroll={() => sync(barRef.current, bodyRef.current)}
        aria-hidden
        className={`sticky bottom-0 z-20 overflow-x-auto overflow-y-hidden border-t border-line bg-card/95 backdrop-blur [scrollbar-color:#9b8fb0_transparent] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#9b8fb0] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:h-3 ${
          overflow ? "" : "hidden"
        }`}
      >
        <div style={{ width, height: 1 }} />
      </div>
    </div>
  );
}
