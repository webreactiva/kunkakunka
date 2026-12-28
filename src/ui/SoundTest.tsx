import { useMutation } from "@tanstack/react-query";
import { Play } from "pixelarticons/react";
import { useI18n } from "../i18n/index.ts";
import { convert, type Way } from "../lib/playable.ts";
import { soundFor } from "../lib/session.ts";

// The first one is what other browsers keep; the rest, what Safari is given
const WAYS: [string, Way | null][] = [["WebM, Opus", null], ["MP4, Opus", "opus-mp4"], ["MP4, AAC", "aac"], ["WAV", "wav"]];
export type Heard = Record<string, string>;

/** A browser does not know that it is mute: only someone who listens does. */
export function SoundTest({ heard, onHeard }: { heard: Heard; onHeard: (f: (h: Heard) => Heard) => void }) {
  const { t } = useI18n(), say = (k: string, v: string) => onHeard((h) => ({ ...h, [k]: v }));
  const make = useMutation({ networkMode: "always", mutationFn: async () => {
    const b = await (await fetch("/sample.webm")).blob(), out: { name: string; src: string }[] = [];
    for (const [name, way] of WAYS) try { out.push({ name, src: URL.createObjectURL(way ? await convert(b, way) : b) }); } catch (e) { say(name, `not made: ${e}`); }
    return out;
  } });
  const play = (name: string, src: string) => {
    const a = new Audio(src);
    a.onerror = () => say(name, `error ${a.error?.code}: ${a.error?.message}`);
    soundFor("playback");
    a.play().catch((e) => say(name, String(e)));
    setTimeout(() => { if (!a.currentTime) say(name, "it does not start"); a.pause(); }, 4000);
  };
  return (
    <>
      <h2>{t.soundTitle}</h2>
      <p>{t.soundWhy}</p>
      {!make.data && <button className="fit" disabled={make.isPending} onClick={() => make.mutate()}>{t.soundMake}</button>}
      <ul className="sounds">
        {make.data?.map(({ name, src }) => (
          <li key={name}>
            <button onClick={() => play(name, src)}><Play />{name}</button>
            <button aria-pressed={heard[name] === "heard"} onClick={() => say(name, "heard")}>{t.soundYes}</button>
            <button aria-pressed={heard[name] === "not heard"} onClick={() => say(name, "not heard")}>{t.soundNo}</button>
          </li>
        ))}
      </ul>
    </>
  );
}
