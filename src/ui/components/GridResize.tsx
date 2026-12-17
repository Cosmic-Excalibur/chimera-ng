import { useEffect } from "react";

/**
 * Resizable wall: invisible grips sit in the gaps between Screen panels. Dragging a grip
 * changes the adjacent grid tracks (in fr units so the layout stays responsive); vertical grips
 * resize the wall's left/right columns and the current tab's columns, horizontal grips its rows.
 */
export function GridResize({ mode }: { mode: string }) {
  useEffect(() => {
    const wall = document.querySelector<HTMLElement>(".wall");
    if (!wall) return;
    const right = wall.querySelector<HTMLElement>(":scope > .right");
    const parents = [wall, right].filter((p): p is HTMLElement => !!p);
    const cleanups: (() => void)[] = [];
    for (const parent of parents) {
      parent.classList.add("grid-resizable");
      const overlay = document.createElement("div");
      overlay.className = "grid-resize-overlay";
      parent.appendChild(overlay);
      type Grip = { el: HTMLDivElement; vertical: boolean; index: number };
      let grips: Grip[] = [];
      const parse = (s: string) => s.split(/\s+/).map(parseFloat).filter((n) => Number.isFinite(n) && n > 0);
      const tracks = () => {
        const cs = getComputedStyle(parent);
        return { cols: parse(cs.gridTemplateColumns), rows: parse(cs.gridTemplateRows), gapC: parseFloat(cs.columnGap) || 0, gapR: parseFloat(cs.rowGap) || 0 };
      };
      const place = () => {
        const { cols, rows, gapC, gapR } = tracks();
        const rect = parent.getBoundingClientRect();
        for (const g of grips) {
          if (g.vertical) {
            const x = cols.slice(0, g.index).reduce((a, b) => a + b, 0) + gapC * (g.index - 1) + gapC / 2;
            g.el.style.left = `${x - 4}px`;
            // In a tab, the column boundary only exists beside the panels that actually meet it:
            // keep the grip and its hover line inside those panels instead of running up through
            // the full-width rows above (Speak's Tube/Vocal folds grip used to cross the score).
            let top = 0, height = rect.height;
            if (parent.classList.contains("right")) {
              const bx = rect.left + x;
              const edge = gapC / 2 + 1.5;
              const near = Array.from(parent.children)
                .filter((c): c is HTMLElement => c instanceof HTMLElement && c.classList.contains("screen"))
                .filter((c) => {
                  const r = c.getBoundingClientRect();
                  return Math.abs(r.right - bx) <= edge || Math.abs(r.left - bx) <= edge;
                });
              if (near.length) {
                const first = near[0].getBoundingClientRect();
                let lo = first.top, hi = first.bottom;
                for (const c of near) {
                  const r = c.getBoundingClientRect();
                  lo = Math.min(lo, r.top);
                  hi = Math.max(hi, r.bottom);
                }
                top = Math.max(0, lo - rect.top);
                height = Math.max(0, hi - lo);
              }
            }
            g.el.style.top = `${top}px`;
            g.el.style.height = `${height}px`;
          } else {
            const y = rows.slice(0, g.index).reduce((a, b) => a + b, 0) + gapR * (g.index - 1) + gapR / 2;
            g.el.style.top = `${y - 4}px`;
            g.el.style.left = "0";
            g.el.style.width = "100%";
          }
        }
      };
      const grab = (e: PointerEvent, grip: Grip) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const el = grip.el;
        el.setPointerCapture(e.pointerId);
        const { cols, rows } = tracks();
        const startX = e.clientX, startY = e.clientY;
        const isWall = parent.classList.contains("wall");
        const minCol = isWall ? 260 : 130;
        const minRow = 70;
        const move = (ev: PointerEvent) => {
          if (grip.vertical) {
            const i = grip.index;
            const dx = ev.clientX - startX;
            const lo = minCol - cols[i - 1], hi = cols[i] - minCol;
            const delta = Math.max(lo, Math.min(hi, dx));
            const next = cols.slice();
            next[i - 1] += delta;
            next[i] -= delta;
            const total = next.reduce((a, b) => a + b, 0);
            // fr equal to the current pixel sizes keeps the responsive share after a window resize
            parent.style.gridTemplateColumns = next.map((n) => `${(n / total) * 1000}fr`).join(" ");
          } else {
            const i = grip.index;
            const dy = ev.clientY - startY;
            const lo = minRow - rows[i - 1], hi = rows[i] - minRow;
            const delta = Math.max(lo, Math.min(hi, dy));
            const next = rows.slice();
            next[i - 1] += delta;
            next[i] -= delta;
            const total = next.reduce((a, b) => a + b, 0);
            parent.style.gridTemplateRows = next.map((n) => `${(n / total) * 1000}fr`).join(" ");
          }
          place();
        };
        const up = () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", up);
          el.removeEventListener("pointercancel", up);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
      };
      const build = () => {
        overlay.innerHTML = "";
        grips = [];
        const { cols, rows } = tracks();
        const add = (vertical: boolean, index: number) => {
          const el = document.createElement("div");
          el.className = `grid-grip ${vertical ? "vertical" : "horizontal"}`;
          el.setAttribute("role", "separator");
          el.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
          el.setAttribute("aria-label", vertical ? "Resize columns" : "Resize rows");
          el.addEventListener("pointerdown", (e) => grab(e, grip));
          const grip: Grip = { el, vertical, index };
          grips.push(grip);
          overlay.appendChild(el);
        };
        for (let i = 1; i < cols.length; i++) add(true, i);
        for (let i = 1; i < rows.length; i++) add(false, i);
        place();
      };
      build();
      const ro = new ResizeObserver(() => {
        const { cols, rows } = tracks();
        const verticals = grips.filter((g) => g.vertical).length, horizontals = grips.filter((g) => !g.vertical).length;
        if (verticals !== Math.max(0, cols.length - 1) || horizontals !== Math.max(0, rows.length - 1)) build();
        else place();
      });
      ro.observe(parent);
      const onWin = () => place();
      window.addEventListener("resize", onWin);
      cleanups.push(() => {
        ro.disconnect();
        window.removeEventListener("resize", onWin);
        overlay.remove();
        parent.classList.remove("grid-resizable");
      });
    }
    return () => {
      for (const c of cleanups) c();
    };
  }, [mode]);
  return null;
}
