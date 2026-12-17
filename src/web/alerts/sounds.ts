import type { Alert } from "../../model/alerts";

/** Each sound runs over three seconds, so alerts due together queue up rather than overlap into one noise. */
export const ALERT_PAUSE_S = 0.3;

export interface AlertPlayer {
  play(alert: Alert): Promise<void>;
  silence(): void;
}

export function alertPlayer(context: BaseAudioContext, load: (alert: Alert) => Promise<ArrayBuffer>): AlertPlayer {
  const buffers = new Map<Alert, Promise<AudioBuffer>>();
  const playing = new Set<AudioBufferSourceNode>();
  let freeAt = 0;
  let queue = Promise.resolve();

  const decoded = (alert: Alert) => {
    let buffer = buffers.get(alert);
    if (!buffer) {
      buffer = load(alert).then((data) => context.decodeAudioData(data));
      // A load that failed, say while the server restarted, is retried on the next alert.
      buffer.catch(() => buffers.delete(alert));
      buffers.set(alert, buffer);
    }
    return buffer;
  };

  return {
    play(alert) {
      queue = queue.then(async () => {
        const buffer = await decoded(alert).catch(() => undefined);
        if (!buffer) return;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        const start = Math.max(context.currentTime, freeAt);
        source.start(start);
        playing.add(source);
        source.onended = () => playing.delete(source);
        freeAt = start + buffer.duration + ALERT_PAUSE_S;
      });
      return queue;
    },
    silence() {
      for (const source of playing) source.stop();
      playing.clear();
      freeAt = 0;
    },
  };
}
