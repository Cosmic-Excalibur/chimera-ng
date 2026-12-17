import { useEffect, useRef, useState, type ReactNode } from "react";

/** A scrolling panel with our thin vertical bar (the native bar is hidden). */
export function ScrollArea({ children, className = "", label = "Scroll" }: { children: ReactNode; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState({ height: 0, top: 0, scrollable: false });
  const drag = useRef<{ y: number; top: number; maxScroll: number; maxThumb: number } | null>(null);
  const update = () => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const h = Math.max(20, (el.clientHeight / Math.max(1, el.scrollHeight)) * el.clientHeight);
    const maxThumb = Math.max(1, el.clientHeight - h);
    setBar({ height: h, top: max > 0 ? (el.scrollTop / max) * maxThumb : 0, scrollable: max > 1 });
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: true, attributes: true });
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  const onThumbDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const el = ref.current;
    if (!el) return;
    drag.current = {
      y: e.clientY,
      top: bar.top,
      maxScroll: el.scrollHeight - el.clientHeight,
      maxThumb: Math.max(1, el.clientHeight - bar.height),
    };
  };
  const onThumbMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current, el = ref.current;
    if (!d || !el) return;
    const maxThumb = Math.max(1, el.clientHeight - (bar.height || 20));
    const top = Math.min(maxThumb, Math.max(0, d.top + e.clientY - d.y));
    el.scrollTop = (top / maxThumb) * (el.scrollHeight - el.clientHeight);
  };
  return (
    <div className={`scroll-area ${className}`}>
      <div className="scroll-area-inner" ref={ref} onScroll={update}>
        {children}
      </div>
      {bar.scrollable && (
        <div className="scroll-track" aria-hidden="true">
          <div
            className="scroll-thumb"
            role="scrollbar"
            aria-label={label}
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((bar.top / Math.max(1, (ref.current?.clientHeight ?? 1) - bar.height)) * 100)}
            style={{ height: bar.height, top: bar.top }}
            onPointerDown={onThumbDown}
            onPointerMove={onThumbMove}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onLostPointerCapture={() => (drag.current = null)}
          />
        </div>
      )}
    </div>
  );
}
