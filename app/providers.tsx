"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import type { Locale } from "./locale";

const localeStorageKey = "paymentrader:locale";
const localeChangeEvent = "paymentrader:locale-change";
let currentLocale: Locale = "zh-Hant";

function getLocaleSnapshot(): Locale {
  try {
    const savedLocale = window.localStorage.getItem(localeStorageKey);
    if (savedLocale === "en-US" || savedLocale === "zh-Hant") return savedLocale;
  } catch {
    // Use the in-memory value when browser storage is unavailable.
  }
  return currentLocale;
}

function getServerLocaleSnapshot(): Locale {
  return "zh-Hant";
}

function subscribeToLocaleChanges(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(localeChangeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(localeChangeEvent, onChange);
  };
}

const LocaleContext = createContext<{ locale: Locale; setLocale: (locale: Locale) => void }>({
  locale: "zh-Hant",
  setLocale: () => undefined,
});

export function useLocale() {
  return useContext(LocaleContext);
}

export function LocaleSwitcher() {
  const { locale, setLocale } = useLocale();
  const nextLocale: Locale = locale === "zh-Hant" ? "en-US" : "zh-Hant";
  const label = locale === "zh-Hant" ? "切換為英文" : "Switch to Traditional Chinese";

  return (
    <button
      type="button"
      className="locale-switcher"
      onClick={() => setLocale(nextLocale)}
      aria-label={label}
      title={label}
      lang={locale === "zh-Hant" ? "en" : "zh-Hant"}
    >
      {locale === "zh-Hant" ? "EN" : "繁中"}
    </button>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribeToLocaleChanges, getLocaleSnapshot, getServerLocaleSnapshot);
  const setLocale = useCallback((nextLocale: Locale) => {
    currentLocale = nextLocale;
    try {
      window.localStorage.setItem(localeStorageKey, nextLocale);
    } catch {
      // The selection remains active in memory when browser storage is unavailable.
    }
    window.dispatchEvent(new Event(localeChangeEvent));
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return <LocaleContext.Provider value={{ locale, setLocale }}>{children}</LocaleContext.Provider>;
}
