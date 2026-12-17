/**
 * The noise in the drums and the bell's clang is random, so a render never matches the shipped files
 * byte for byte; those are the ones approved by ear, and `sounds.test.ts` pins them. Replace a shipped
 * file only with a render that has itself been approved by ear.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RATE = 44100;
const out = process.argv[2];
if (!out) throw new Error("usage: bun scripts/alert-sounds.ts <outdir>");
mkdirSync(out, { recursive: true });

type Track = Float32Array;
const track = (seconds: number): Track => new Float32Array(Math.ceil(RATE * seconds));
const at = (t: number) => Math.floor(t * RATE);
const rnd = () => Math.random() * 2 - 1;

// Bronze church bell: hum, prime, minor tierce, quint, nominal; detuned pairs beat as a real bell does.
function bell(buf: Track, t: number, strike: number, amp: number) {
  const partials: [number, number, number][] = [
    [0.5, 0.55, 0.9], [0.502, 0.3, 0.9], [1, 0.8, 1.6], [1.003, 0.4, 1.6], [1.19, 0.6, 2.2],
    [1.5, 0.35, 2.8], [2, 0.7, 3.2], [2.005, 0.3, 3.2], [2.51, 0.25, 4.5], [2.66, 0.2, 5], [3.01, 0.2, 6], [4.07, 0.12, 9], [5.2, 0.08, 12],
  ];
  const start = at(t);
  for (let i = 0; i < at(3.5) && start + i < buf.length; i++) {
    const s = i / RATE;
    let v = 0;
    for (const [r, a, d] of partials) v += a * Math.sin(2 * Math.PI * strike * r * s) * Math.exp(-s * d);
    const clang = rnd() * Math.exp(-s * 120) * 0.5;
    buf[start + i] += (v + clang) * amp * Math.min(1, s / 0.001);
  }
}

// Brass: harmonics whose upper partials grow with loudness, a lip scoop up into pitch and breath.
function brass(buf: Track, t: number, freq: number, dur: number, amp: number, opts: { scoop?: number; fall?: number; bright?: number } = {}) {
  const { scoop = 0.94, fall = 1, bright = 1 } = opts;
  const start = at(t);
  const len = at(dur);
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const s = i / RATE;
    const k = s / dur;
    const attack = 1 - Math.exp(-s / 0.025);
    const release = Math.min(1, (dur - s) / 0.08);
    const loud = attack * release * (0.85 + 0.15 * Math.sin(Math.PI * Math.min(1, k * 1.5)));
    const pitch = freq * (1 - (1 - scoop) * Math.exp(-s / 0.03)) * (1 + (fall - 1) * k * k);
    const vib = 1 + 0.005 * Math.sin(2 * Math.PI * 5.2 * s) * Math.min(1, s / 0.3);
    phase += (pitch * vib) / RATE;
    let v = 0;
    for (let h = 1; h <= 14; h++) {
      if (pitch * h > 9000) break;
      const weight = Math.pow(loud * bright, (h - 1) * 0.35) / h ** 0.6;
      v += weight * Math.sin(2 * Math.PI * h * phase);
    }
    lp += 0.2 * (rnd() - lp);
    buf[start + i] += (v * 0.3 + lp * 0.04 * attack) * loud * amp;
  }
}

// The head's pitch settles fast; the noise burst is the stick.
function timpani(buf: Track, t: number, freq: number, amp: number) {
  const start = at(t);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < at(1.6) && start + i < buf.length; i++) {
    const s = i / RATE;
    const f = freq * (1 + 0.08 * Math.exp(-s * 25));
    p1 += f / RATE;
    p2 += (f * 1.5) / RATE;
    const v = Math.sin(2 * Math.PI * p1) * Math.exp(-s * 3) + 0.4 * Math.sin(2 * Math.PI * p2) * Math.exp(-s * 5);
    buf[start + i] += (v + rnd() * Math.exp(-s * 60) * 0.4) * amp;
  }
}

function roll(buf: Track, t: number, dur: number, freq: number, amp: number) {
  for (let x = 0; x < dur; x += 0.045) timpani(buf, t + x, freq, amp * (0.6 + 0.4 * (x / dur)) * (0.85 + 0.15 * Math.random()));
}

// Schroeder reverb (damped combs into allpasses), tuned as a large stone hall.
function hall(dry: Track, wet: number): Track {
  const res = new Float32Array(dry.length);
  const combs = [1687, 1601, 2053, 2251].map((n) => ({ line: new Float32Array(n), i: 0, lp: 0 }));
  const alls = [347, 113, 37].map((n) => ({ line: new Float32Array(n), i: 0 }));
  for (let k = 0; k < dry.length; k++) {
    let s = 0;
    for (const c of combs) {
      const y = c.line[c.i];
      c.lp = y * 0.7 + c.lp * 0.3;
      c.line[c.i] = dry[k] + c.lp * 0.84;
      c.i = (c.i + 1) % c.line.length;
      s += y;
    }
    s /= combs.length;
    for (const a of alls) {
      const y = a.line[a.i];
      const x = s + y * 0.7;
      a.line[a.i] = x;
      a.i = (a.i + 1) % a.line.length;
      s = y - x * 0.7;
    }
    res[k] = dry[k] + s * wet;
  }
  return res;
}

function write(name: string, buf: Track) {
  let peak = 0;
  for (const v of buf) peak = Math.max(peak, Math.abs(v));
  const scale = 0.85 / peak;
  const fade = at(0.15);
  const view = new DataView(new ArrayBuffer(44 + buf.length * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); view.setUint32(4, 36 + buf.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); str(36, "data"); view.setUint32(40, buf.length * 2, true);
  buf.forEach((v, i) => {
    const tail = Math.min(1, (buf.length - i) / fade);
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v * scale * tail)) * 0x7fff, true);
  });
  writeFileSync(join(out, `${name}.wav`), new Uint8Array(view.buffer));
}

// An agent waits on you: the town bell, rung as an alarm, swinging so each stroke lands a little differently.
{
  const b = track(3.6);
  [0, 0.42, 0.84, 1.26].forEach((x, i) => bell(b, 0.02 + x, 523.25, i % 2 ? 0.8 : 1));
  write("waiting", hall(b, 0.45));
}

// A PR failed: the war horn, one long low call that sags at the end, over a drum.
{
  const b = track(3.4);
  timpani(b, 0.02, 65.4, 0.7);
  brass(b, 0.05, 130.81, 1.0, 0.8, { scoop: 0.9 });
  brass(b, 1.15, 130.81, 1.6, 0.9, { scoop: 0.9, fall: 0.94 });
  write("fail", hall(b, 0.5));
}

// A PR is ready: a trumpet fanfare in two voices over a drum roll, ending on a held chord.
{
  const b = track(3.4);
  roll(b, 0.02, 0.62, 98, 0.35);
  const lead: [number, number, number][] = [[0.05, 392, 0.14], [0.21, 392, 0.14], [0.37, 392, 0.14], [0.53, 523.25, 1.2]];
  const second: [number, number, number][] = [[0.05, 261.63, 0.14], [0.21, 261.63, 0.14], [0.37, 261.63, 0.14], [0.53, 392, 1.2]];
  for (const [t, f, d] of lead) brass(b, t, f, d, 0.55, { bright: 1.1 });
  for (const [t, f, d] of second) brass(b, t, f, d, 0.45, { bright: 1 });
  brass(b, 0.53, 329.63, 1.2, 0.35, { bright: 1 });
  timpani(b, 0.53, 65.4, 0.9);
  write("ready", hall(b, 0.45));
}
console.log("ok");
