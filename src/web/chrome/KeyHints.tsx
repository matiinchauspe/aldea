import { useEffect, useState } from "react";
import { t, type Lang } from "../../i18n";
import { loadHintsSeen, saveHintsSeen } from "./shortcuts";

const SHOW_MS = 6_000;
const FADE_MS = 1_000;

/** Marked seen as it shows, so a reload during the fade does not bring it back. */
export function KeyHints({ lang, storage }: { lang: Lang; storage: Storage | undefined }) {
  const [phase, setPhase] = useState<"shown" | "fading" | "gone">(() => (loadHintsSeen(storage) ? "gone" : "shown"));
  useEffect(() => {
    if (phase === "gone") return;
    saveHintsSeen(storage);
    const fade = setTimeout(() => setPhase("fading"), SHOW_MS);
    const gone = setTimeout(() => setPhase("gone"), SHOW_MS + FADE_MS);
    return () => {
      clearTimeout(fade);
      clearTimeout(gone);
    };
  }, []);
  if (phase === "gone") return null;
  return <div className={`key-hints overlay-card${phase === "fading" ? " fading" : ""}`}>{t(lang, "keyHints")}</div>;
}
