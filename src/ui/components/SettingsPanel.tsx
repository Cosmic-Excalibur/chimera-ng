import { useMemo, useState, type ReactNode } from "react";
import { useSettings } from "../settings.ts";
import { useSpeech } from "../speech.ts";
import { Slider, Toggle } from "./Controls.tsx";
import { Screen } from "./Screen.tsx";
import { ToneEditor } from "./ToneEditor.tsx";
import { ScrollArea } from "./ScrollArea.tsx";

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
        <ScrollArea className="settings-scroll" label="Settings scroll">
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
