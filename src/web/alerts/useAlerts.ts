import { useEffect, useRef } from "react";
import { alertsBetween, watchOf, type Alert, type Watch } from "../../model/alerts";
import type { Village } from "../../model/village";
import type { Plates } from "../usePlates";
import fail from "./fail.wav";
import ready from "./ready.wav";
import { alertPlayer, type AlertPlayer } from "./sounds";
import waiting from "./waiting.wav";

const SOUND_URLS: Record<Alert, string> = { waiting, fail, ready };

const fetchSound = (alert: Alert) => fetch(SOUND_URLS[alert]).then((response) => response.arrayBuffer());

/**
 * Runs on each board frame and plates poll, never on the canvas's draw loop, which slows to one frame
 * a second while the terminal panel has focus. The comparison runs while muted too, so unmuting never
 * replays what happened in the meantime.
 */
export function useAlerts(village: Village | undefined, plates: Plates | undefined, openAgent: string | undefined, muted: boolean): void {
  const previous = useRef<Watch>({});
  const audio = useRef<{ context: AudioContext; player: AlertPlayer } | undefined>(undefined);
  useEffect(() => {
    if (muted) audio.current?.player.silence();
  }, [muted]);
  useEffect(() => {
    // A source that is down keeps its last known part, so its return is compared, not taken as a first load.
    const next = { ...previous.current, ...watchOf(village, plates, new Date()) };
    const alerts = alertsBetween(previous.current, next, openAgent);
    previous.current = next;
    if (muted || alerts.length === 0 || typeof AudioContext === "undefined") return;
    audio.current ??= (() => {
      const context = new AudioContext();
      return { context, player: alertPlayer(context, fetchSound) };
    })();
    // Browsers hold audio until the page has had a gesture; a sound due before that is lost.
    if (audio.current.context.state === "suspended") void audio.current.context.resume();
    for (const alert of alerts) void audio.current.player.play(alert);
  }, [village, plates, openAgent, muted]);
}
