import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Alert } from "../../model/alerts";
import { ALERT_PAUSE_S, alertPlayer } from "./sounds";

const ALERTS: Alert[] = ["waiting", "fail", "ready"];

// The sha1 of each file Matías approved by ear; a re-render is never byte-identical, so it must not slip in.
const APPROVED: Record<Alert, string> = {
  waiting: "ed6156bf3394b10af8beccd527bf6435a8db8adc",
  fail: "859e516b77486e09943b2c4f752bdf1ca9692427",
  ready: "fa2f304769eb62a5e899e6aa0b3e3b7df9a3db02",
};

const shipped = (alert: Alert) => readFileSync(join(import.meta.dir, `${alert}.wav`));

describe("the shipped sounds", () => {
  test.each(ALERTS)("%s is the approved file", (alert) => {
    expect(createHash("sha1").update(shipped(alert)).digest("hex")).toBe(APPROVED[alert]);
  });

  test.each(ALERTS)("%s is a 44.1 kHz mono 16-bit WAV", (alert) => {
    const file = shipped(alert);
    expect(file.toString("ascii", 0, 4)).toBe("RIFF");
    expect(file.toString("ascii", 8, 12)).toBe("WAVE");
    expect(file.readUInt16LE(22)).toBe(1);
    expect(file.readUInt32LE(24)).toBe(44100);
    expect(file.readUInt16LE(34)).toBe(16);
  });
});

const DURATION: Record<Alert, number> = { waiting: 3.6, fail: 3.4, ready: 3.4 };

function fakeAudio(now = 10) {
  const started: { alert: Alert; at: number; stopped: boolean }[] = [];
  const loads: Alert[] = [];
  const context = {
    currentTime: now,
    destination: {},
    decodeAudioData: async (data: ArrayBuffer) => {
      const alert = new TextDecoder().decode(data) as Alert;
      return { alert, duration: DURATION[alert] };
    },
    createBufferSource() {
      const source = {
        buffer: undefined as { alert: Alert; duration: number } | undefined,
        connect: () => source,
        start(at: number) {
          started.push((entry = { alert: source.buffer!.alert, at, stopped: false }));
        },
        stop: () => {
          entry.stopped = true;
        },
      };
      let entry!: (typeof started)[number];
      return source;
    },
  };
  const load = async (alert: Alert) => {
    loads.push(alert);
    return new TextEncoder().encode(alert).buffer as ArrayBuffer;
  };
  return { context, started, loads, player: alertPlayer(context as unknown as BaseAudioContext, load) };
}

describe("alertPlayer", () => {
  test("plays an alert now when nothing is sounding", async () => {
    const { player, started } = fakeAudio();
    await player.play("fail");
    expect(started).toEqual([{ alert: "fail", at: 10, stopped: false }]);
  });

  test("two alerts due at once play one after the other, never over each other", async () => {
    const { player, started } = fakeAudio();
    await Promise.all([player.play("waiting"), player.play("ready")]);
    expect(started.map((s) => s.alert)).toEqual(["waiting", "ready"]);
    expect(started[1]!.at).toBeCloseTo(10 + 3.6 + ALERT_PAUSE_S);
  });

  test("an alert due while another still sounds waits for it to end", async () => {
    const audio = fakeAudio();
    await audio.player.play("fail");
    audio.context.currentTime = 11;
    await audio.player.play("waiting");
    expect(audio.started[1]!.at).toBeCloseTo(10 + 3.4 + ALERT_PAUSE_S);
  });

  test("an alert after the last one ended plays at once", async () => {
    const audio = fakeAudio();
    await audio.player.play("fail");
    audio.context.currentTime = 20;
    await audio.player.play("ready");
    expect(audio.started[1]!.at).toBe(20);
  });

  test("each file is loaded once", async () => {
    const { player, loads } = fakeAudio();
    await player.play("waiting");
    await player.play("waiting");
    await player.play("fail");
    expect(loads).toEqual(["waiting", "fail"]);
  });

  test("silence stops what sounds and what is queued, and frees the queue", async () => {
    const audio = fakeAudio();
    await Promise.all([audio.player.play("waiting"), audio.player.play("fail")]);
    audio.player.silence();
    expect(audio.started.map((s) => s.stopped)).toEqual([true, true]);
    audio.context.currentTime = 11;
    await audio.player.play("ready");
    expect(audio.started[2]!.at).toBe(11);
  });

  test("a file that fails to load is skipped and does not block the next alert", async () => {
    const { context, started } = fakeAudio();
    const player = alertPlayer(context as unknown as BaseAudioContext, async (alert) => {
      if (alert === "fail") throw new Error("offline");
      return new TextEncoder().encode(alert).buffer as ArrayBuffer;
    });
    await Promise.all([player.play("fail"), player.play("ready")]);
    expect(started).toEqual([{ alert: "ready", at: 10, stopped: false }]);
  });
});
