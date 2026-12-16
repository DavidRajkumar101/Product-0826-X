import { useI18n, type Language } from "../lib/i18n";

export function LanguageSelector() {
  const { language, languages, setLanguage, t } = useI18n();
  return (
    <div className="language-selector" role="group" aria-label={t("language.group")}>
      {languages.map((entry) => (
        <button
          key={entry.code}
          type="button"
          className={language === entry.code ? "active" : ""}
          aria-pressed={language === entry.code}
          onClick={() => setLanguage(entry.code as Language)}
        >
          {entry.nativeName}
        </button>
      ))}
    </div>
  );
}
