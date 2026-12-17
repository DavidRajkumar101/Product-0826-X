import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { STATUS_LABELS } from "./format";

export const LANGUAGES = [
  { code: "en-IN", nativeName: "English", englishName: "English" },
  { code: "hi-IN", nativeName: "हिन्दी", englishName: "Hindi" },
  { code: "ta-IN", nativeName: "தமிழ்", englishName: "Tamil" },
] as const;

export type Language = (typeof LANGUAGES)[number]["code"];
type Dictionary = Record<string, string>;

import { EN } from "./i18n-en";

const LOCALE_LOADERS = {
  "hi-IN": () => import("./i18n-hi").then((module) => module.HI),
  "ta-IN": () => import("./i18n-ta").then((module) => module.TA),
} as const;

export const TRANSLATIONS: Record<Language, Dictionary> = {
  "en-IN": EN,
  "hi-IN": {},
  "ta-IN": {},
};

interface I18nValue {
  language: Language;
  languages: typeof LANGUAGES;
  setLanguage: (language: Language) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  formatMoney: (paise: number | null | undefined) => string;
  formatDateTime: (iso: string | number | Date) => string;
  formatRelativeTime: (iso: string | number | Date) => string;
  localizedError: (message: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);
const STORAGE_KEY = "nego.language";

function initialLanguage(): Language {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value && LANGUAGES.some((entry) => entry.code === value)) return value as Language;
  } catch {
    // English remains available when storage is unavailable.
  }
  return "en-IN";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);
  const [dictionaryVersion, setDictionaryVersion] = useState(0);

  useEffect(() => {
    document.documentElement.lang = language;
    if (language === "en-IN" || Object.keys(TRANSLATIONS[language]).length > 0) return;
    let cancelled = false;
    void LOCALE_LOADERS[language]().then((dictionary) => {
      if (cancelled) return;
      TRANSLATIONS[language] = dictionary;
      setDictionaryVersion((version) => version + 1);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [language]);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* in-memory choice still works */ }
  }, []);

  const t = useCallback((key: string, params?: Record<string, string | number>) => {
    const template = TRANSLATIONS[language][key] ?? TRANSLATIONS["en-IN"][key] ?? key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match));
  }, [language, dictionaryVersion]);

  const formatMoney = useCallback((paise: number | null | undefined) => {
    if (paise === null || paise === undefined || Number.isNaN(paise)) return "—";
    const whole = paise % 100 === 0;
    return new Intl.NumberFormat(language, {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(paise / 100);
  }, [language]);

  const formatDateTime = useCallback((iso: string | number | Date) => {
    return new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
  }, [language]);

  const formatRelativeTime = useCallback((iso: string | number | Date) => {
    const seconds = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    if (seconds < 60) return t("time.secondsAgo", { count: seconds });
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return t("time.minutesAgo", { count: minutes });
    const hours = Math.round(minutes / 60);
    if (hours < 24) return t("time.hoursAgo", { count: hours });
    return t("time.daysAgo", { count: Math.round(hours / 24) });
  }, [t]);

  const localizedError = useCallback((message: string) => {
    const lower = message.toLowerCase();
    if (lower.includes("failed to fetch") || lower.includes("network") || lower.includes("connection")) return t("error.network");
    if (lower.includes("session_expired") || lower.includes("sign in again") || lower.includes("session has expired")) return t("error.session");
    if (lower.includes("permission") || lower.includes("forbidden")) return t("error.permission");
    if (lower.includes("request failed")) return t("error.request");
    return message;
  }, [t]);

  const value = useMemo(() => ({ language, languages: LANGUAGES, setLanguage, t, formatMoney, formatDateTime, formatRelativeTime, localizedError }), [language, setLanguage, t, formatMoney, formatDateTime, formatRelativeTime, localizedError]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}

export function useLocalizedStatus(): (status: string) => string {
  const { t } = useI18n();
  return useCallback((status: string) => {
    const key = `status.${status}`;
    const translated = t(key);
    return translated === key ? STATUS_LABELS[status] ?? status.replaceAll("_", " ").toLowerCase() : translated;
  }, [t]);
}
