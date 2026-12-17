import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSettings } from "../settings.ts";
import { useSpeech } from "../speech.ts";
import { Slider, Toggle } from "./Controls.tsx";
import { Screen } from "./Screen.tsx";
import { ToneEditor } from "./ToneEditor.tsx";

/** A settings list whose vertical scrollbar is drawn by us (the native bar is hidden). */
function ScrollArea({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState({ height: 0, top: 0, scrollable: false });
  const drag = useRef<{ y: number; top: number; maxScroll: number; maxThumb: number } | null>(null);
  const update = () => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const h = Math.max(28, (el.clientHeight / Math.max(1, el.scrollHeight)) * el.clientHeight);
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
    const maxThumb = Math.max(1, el.clientHeight - (bar.height || 28));
    const top = Math.min(maxThumb, Math.max(0, d.top + e.clientY - d.y));
    el.scrollTop = (top / maxThumb) * (el.scrollHeight - el.clientHeight);
  };
  return (
    <div className="settings-scroll">
      <div className="settings-scroll-inner" ref={ref} onScroll={update}>
        {children}
      </div>
      {bar.scrollable && (
        <div className="settings-track" aria-hidden="true">
          <div
            className="settings-thumb"
            role="scrollbar"
            aria-label="Settings scroll"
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

interface Item {
  id: string;
  title: string;
  desc: string;
  keywords: string;
  content: ReactNode;
  wide?: boolean;
}

/** The Settings tab's right column: searchable settings with an in-page scrollbar. */
export function SettingsRight() {
  const settings = useSettings();
  const rateMin = useSpeech((s) => s.rateMin);
  const rateMax = useSpeech((s) => s.rateMax);
  const editSpeech = useSpeech((s) => s.edit);
  const [query, setQuery] = useState("");
  const items: Item[] = useMemo(
    () => [
      {
        id: "vowel-transitions",
        title: "Vowel transitions",
        desc: "Smoothly move opening, tongue position and rounding between vowels in a syllable.",
        keywords: "vowel transition diphthong glide smooth coarticulation",
        content: <Toggle label="On" checked={settings.vowelTransitions} onChange={(v) => settings.setVowelTransitions(v)} />,
      },
      {
        id: "breathy-flow",
        title: "清音浊流",
        desc: "Voiceless stops and affricates release with a breathy voiced airflow (breathy voiced release).",
        keywords: "清音浊流 breathy voiced release voiceless airflow wu",
        content: <Toggle label="On" checked={settings.breathyFlow} onChange={(v) => settings.setBreathyFlow(v)} />,
      },
      {
        id: "hanzi-reference",
        title: "汉字参照",
        desc: "Show Chinese characters above the IPA at the mouth and under each syllable in the gestural score.",
        keywords: "汉字 中文 hanzi chinese reference subtitle",
        content: <Toggle label="On" checked={settings.hanziReference} onChange={(v) => settings.setHanziReference(v)} />,
      },
      {
        id: "custom-tones",
        title: "Custom tones",
        desc: "Name a tone, define it with five-level notation or a drawn curve, then write [name] after a syllable.",
        keywords: "tone custom name 调名 声调 curve levels editor",
        content: <ToneEditor />,
        wide: true,
      },
      {
        id: "rate-range",
        title: "Rate range",
        desc: "The lower and upper limits of the Rate sliders in Speak and Learn (0.10–4.00×).",
        keywords: "rate speed tempo minimum maximum range slider",
        content: (
          <div className="settings-rate">
            <Slider label="Minimum" value={rateMin} min={0.1} max={4} onChange={(v) => editSpeech({ rateMin: Math.min(v, rateMax - 0.05) })} format={(v) => `${v.toFixed(2)}×`} />
            <Slider label="Maximum" value={rateMax} min={0.1} max={4} onChange={(v) => editSpeech({ rateMax: Math.max(v, rateMin + 0.05) })} format={(v) => `${v.toFixed(2)}×`} />
          </div>
        ),
      },
    ],
    [settings, rateMin, rateMax, editSpeech],
  );
  const q = query.trim().toLowerCase();
  const shown = q ? items.filter((i) => `${i.title} ${i.desc} ${i.keywords}`.toLowerCase().includes(q)) : items;
  return (
    <div className="right right-settings">
      <Screen className="settings-screen" title="Settings" sub="Search and adjust the voice">
        <div className="settings-search">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search settings" aria-label="Search settings" />
        </div>
        <ScrollArea>
          {shown.map((item) => (
            <section key={item.id} className={`settings-item${item.wide ? " wide" : ""}`} aria-label={item.title}>
              <div className="settings-copy">
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </div>
              <div className="settings-control">{item.content}</div>
            </section>
          ))}
          {!shown.length && <p className="settings-empty">No settings match “{query}”.</p>}
        </ScrollArea>
      </Screen>
    </div>
  );
}
