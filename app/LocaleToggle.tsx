"use client";

import { text, useLocale } from "./locale";

export function LocaleToggle() {
  const { locale, setLocale } = useLocale();
  const nextLocale = locale === "en" ? "zh-TW" : "en";
  return (
    <button
      type="button"
      className="locale-toggle"
      onClick={() => setLocale(nextLocale)}
      aria-label={text(locale, "切換為 English", "Switch to 繁體中文")}
      title={text(locale, "切換語言", "Switch language")}
    >
      {locale === "en" ? "繁中" : "EN"}
    </button>
  );
}
