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

const EN: Dictionary = {
  "nav.home": "Home",
  "nav.search": "Search",
  "nav.cart": "Cart",
  "nav.bids": "Bids",
  "nav.orders": "Orders",
  "nav.account": "You",
  "auth.signIn": "Sign in",
  "auth.continue": "Sign in to continue",
  "auth.goToArea": "Go to my area",
  "auth.areaFor": "This area is for {role}s",
  "auth.signedInAs": "You are signed in as {role}.",
  "language.title": "Language",
  "language.subtitle": "Choose your language. English is used whenever a translation is unavailable.",
  "language.group": "Choose language",
  "error.network": "Could not connect to the server. Please try again.",
  "error.session": "Your session has expired. Please sign in again.",
  "error.permission": "You do not have permission for this action.",
  "error.request": "The request could not be completed. Please try again.",
  "status.AWAITING_PAYMENT": "Awaiting payment",
  "status.CONFIRMED": "Confirmed",
  "status.SHOP_ACCEPTED": "Shop accepted",
  "status.PREPARING": "Preparing",
  "status.READY_FOR_PICKUP": "Ready for pickup",
  "status.RIDER_ASSIGNED": "Rider assigned",
  "status.PICKED_UP": "Picked up",
  "status.OUT_FOR_DELIVERY": "Out for delivery",
  "status.DELIVERED": "Delivered",
  "status.COMPLETED": "Completed",
  "status.CANCELLED": "Cancelled",
  "status.CANCELLATION_REQUESTED": "Cancellation requested",
  "status.SUBMITTED": "Open",
  "status.SHOPS_NOTIFIED": "Sent to shops",
  "status.OFFERS_RECEIVED": "Offers received",
  "status.SELECTION_PENDING": "Choose an offer",
  "status.SELECTED": "Selected",
  "status.EXPIRED": "Expired",
  "status.ACCEPTED_AT_TARGET": "At your price",
  "status.COUNTERED": "Counter offer",
  "status.INVALIDATED": "Closed",
};

const HI: Dictionary = {
  "nav.home": "होम",
  "nav.search": "खोजें",
  "nav.cart": "कार्ट",
  "nav.bids": "बोलियाँ",
  "nav.orders": "ऑर्डर",
  "nav.account": "आप",
  "auth.signIn": "साइन इन करें",
  "auth.continue": "जारी रखने के लिए साइन इन करें",
  "auth.goToArea": "अपने क्षेत्र में जाएँ",
  "auth.areaFor": "यह क्षेत्र {role} के लिए है",
  "auth.signedInAs": "आप {role} के रूप में साइन इन हैं।",
  "language.title": "भाषा",
  "language.subtitle": "अपनी भाषा चुनें। जहाँ अनुवाद उपलब्ध नहीं है, वहाँ अंग्रेज़ी दिखाई देगी।",
  "language.group": "भाषा चुनें",
  "error.network": "सर्वर से संपर्क नहीं हो पा रहा है। कृपया पुनः प्रयास करें।",
  "error.session": "आपका सत्र समाप्त हो गया है। कृपया फिर से साइन इन करें।",
  "error.permission": "इस कार्रवाई की अनुमति आपके पास नहीं है।",
  "error.request": "अनुरोध पूरा नहीं हो सका। कृपया पुनः प्रयास करें।",
  "status.AWAITING_PAYMENT": "भुगतान बाकी",
  "status.CONFIRMED": "पुष्ट",
  "status.SHOP_ACCEPTED": "दुकान स्वीकार",
  "status.PREPARING": "तैयारी जारी",
  "status.READY_FOR_PICKUP": "पिकअप के लिए तैयार",
  "status.RIDER_ASSIGNED": "राइडर नियुक्त",
  "status.PICKED_UP": "पिकअप पूरा",
  "status.OUT_FOR_DELIVERY": "डिलीवरी के लिए निकला",
  "status.DELIVERED": "डिलीवर",
  "status.COMPLETED": "पूर्ण",
  "status.CANCELLED": "रद्द",
  "status.CANCELLATION_REQUESTED": "रद्दीकरण अनुरोध",
  "status.SUBMITTED": "खुला",
  "status.SHOPS_NOTIFIED": "दुकानों को भेजा गया",
  "status.OFFERS_RECEIVED": "ऑफ़र प्राप्त",
  "status.SELECTION_PENDING": "ऑफ़र चुनें",
  "status.SELECTED": "चयनित",
  "status.EXPIRED": "समाप्त",
  "status.ACCEPTED_AT_TARGET": "आपकी कीमत पर",
  "status.COUNTERED": "प्रति-ऑफ़र",
  "status.INVALIDATED": "बंद",
};

const TA: Dictionary = {
  "nav.home": "முகப்பு",
  "nav.search": "தேடல்",
  "nav.cart": "கூடை",
  "nav.bids": "விலை போட்டியம்",
  "nav.orders": "ஆர்டர்கள்",
  "nav.account": "நீங்கள்",
  "auth.signIn": "உள்நுழையவும்",
  "auth.continue": "தொடர உள்நுழையவும்",
  "auth.goToArea": "எனது பகுதிக்குச் செல்லவும்",
  "auth.areaFor": "இந்தப் பகுதி {role}களுக்கானது",
  "auth.signedInAs": "நீங்கள் {role} ஆக உள்நுழைந்துள்ளீர்கள்.",
  "language.title": "மொழி",
  "language.subtitle": "உங்கள் மொழியைத் தேர்வு செய்யவும். மொழிபெயர்ப்பு இல்லாத இடங்களில் ஆங்கிலம் காண்பிக்கப்படும்.",
  "language.group": "மொழியைத் தேர்வு செய்யவும்",
  "error.network": "சேவையகத்துடன் தொடர்பு கொள்ள முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",
  "error.session": "உங்கள் அமர்வு காலாவதியானது. மீண்டும் உள்நுழையவும்.",
  "error.permission": "இந்தச் செயலுக்கு உங்களுக்கு அனுமதி இல்லை.",
  "error.request": "கோரிக்கையை நிறைவேற்ற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",
  "status.AWAITING_PAYMENT": "கட்டணம் நிலுவையில்",
  "status.CONFIRMED": "உறுதி செய்யப்பட்டது",
  "status.SHOP_ACCEPTED": "கடை ஏற்றுக்கொண்டது",
  "status.PREPARING": "தயாரிப்பில்",
  "status.READY_FOR_PICKUP": "எடுத்துச் செல்ல தயார்",
  "status.RIDER_ASSIGNED": "ரைடர் நியமிக்கப்பட்டார்",
  "status.PICKED_UP": "எடுத்துக் கொள்ளப்பட்டது",
  "status.OUT_FOR_DELIVERY": "விநியோகத்திற்கு வெளியே",
  "status.DELIVERED": "விநியோகிக்கப்பட்டது",
  "status.COMPLETED": "முடிந்தது",
  "status.CANCELLED": "ரத்து செய்யப்பட்டது",
  "status.CANCELLATION_REQUESTED": "ரத்து கோரிக்கை",
  "status.SUBMITTED": "திறந்தது",
  "status.SHOPS_NOTIFIED": "கடைகளுக்கு அனுப்பப்பட்டது",
  "status.OFFERS_RECEIVED": "சலுகைகள் கிடைத்தன",
  "status.SELECTION_PENDING": "சலுகையைத் தேர்வு செய்யவும்",
  "status.SELECTED": "தேர்வு செய்யப்பட்டது",
  "status.EXPIRED": "காலாவதியானது",
  "status.ACCEPTED_AT_TARGET": "உங்கள் விலையில்",
  "status.COUNTERED": "எதிர் சலுகை",
  "status.INVALIDATED": "மூடப்பட்டது",
};

export const TRANSLATIONS: Record<Language, Dictionary> = {
  "en-IN": EN,
  "hi-IN": HI,
  "ta-IN": TA,
};

interface I18nValue {
  language: Language;
  languages: typeof LANGUAGES;
  setLanguage: (language: Language) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  formatMoney: (paise: number | null | undefined) => string;
  formatDateTime: (iso: string | number | Date) => string;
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

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* in-memory choice still works */ }
  }, []);

  const t = useCallback((key: string, params?: Record<string, string | number>) => {
    const template = TRANSLATIONS[language][key] ?? TRANSLATIONS["en-IN"][key] ?? key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match));
  }, [language]);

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

  const localizedError = useCallback((message: string) => {
    const lower = message.toLowerCase();
    if (lower.includes("failed to fetch") || lower.includes("network") || lower.includes("connection")) return t("error.network");
    if (lower.includes("session_expired") || lower.includes("sign in again") || lower.includes("session has expired")) return t("error.session");
    if (lower.includes("permission") || lower.includes("forbidden")) return t("error.permission");
    if (lower.includes("request failed")) return t("error.request");
    return message;
  }, [t]);

  const value = useMemo(() => ({ language, languages: LANGUAGES, setLanguage, t, formatMoney, formatDateTime, localizedError }), [language, setLanguage, t, formatMoney, formatDateTime, localizedError]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}

export function useLocalizedStatus(): (status: string) => string {
  const { language } = useI18n();
  return useCallback((status: string) => TRANSLATIONS[language][`status.${status}`] ?? STATUS_LABELS[status] ?? status.replaceAll("_", " ").toLowerCase(), [language]);
}
