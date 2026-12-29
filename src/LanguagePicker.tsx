import { LANGUAGES, setLanguage, useLanguage, useStrings, type Language } from './i18n';

export function LanguagePicker() {
  const language = useLanguage();
  const t = useStrings();
  return (
    <select
      aria-label={t.language}
      value={language}
      onChange={(e) => setLanguage(e.target.value as Language)}
    >
      {LANGUAGES.map(({ code, name }) => (
        <option key={code} value={code} lang={code}>
          {name}
        </option>
      ))}
    </select>
  );
}
