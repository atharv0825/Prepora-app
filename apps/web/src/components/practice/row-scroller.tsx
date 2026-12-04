"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Shows the first `rows` rows of a card grid and scrolls the rest. Card heights change with the
// title and the screen (1 to 4 columns), so the height is measured: it ends where the last
// visible row's tallest card ends. With `rows` rows or fewer there is no scrolling at all.
// The padding leaves room for the cards' shadows, hover lift and focus ring inside the box.

export function RowScroller({ rows = 3, children }: { rows?: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [maxHeight, setMaxHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    const list = el?.firstElementChild as HTMLElement | null;
    if (!el || !list) return;
    const measure = () => {
      const items = Array.from(list.children) as HTMLElement[];
      // Items in the same row share an offsetTop (relative to the box, which is `relative`).
      const tops = [...new Set(items.map((i) => i.offsetTop))].sort((a, b) => a - b);
      if (tops.length <= rows) return setMaxHeight(null);
      const lastTop = tops[rows - 1];
      const bottom = Math.max(...items.filter((i) => i.offsetTop === lastTop).map((i) => i.offsetTop + i.offsetHeight));
      setMaxHeight(bottom + parseFloat(getComputedStyle(el).paddingBottom));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [rows]);

  return (
    <div
      ref={box}
      data-testid="row-scroller"
      className="relative -m-3 overflow-y-auto overscroll-contain p-3"
      style={maxHeight ? { maxHeight } : undefined}
    >
      {children}
    </div>
  );
}
