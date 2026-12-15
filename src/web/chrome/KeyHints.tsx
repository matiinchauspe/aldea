import { t, type Lang } from "../../i18n";

export function KeyHints({ lang }: { lang: Lang }) {
  return <div className="key-hints overlay-card">{t(lang, "keyHints")}</div>;
}
