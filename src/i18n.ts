import { useSyncExternalStore } from 'react';
import { en, type Strings } from './strings/en';
import { es } from './strings/es';
import { ht } from './strings/ht';

const all = { en, es, ht } satisfies Record<string, Strings>;
export type Language = keyof typeof all;
export const LANGUAGES: { code: Language; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'ht', name: 'Kreyòl ayisyen' },
];

const STORAGE_KEY = 'language';
const listeners = new Set<() => void>();
const isLanguage = (code: string | null | undefined): code is Language =>
  LANGUAGES.some((language) => language.code === code);

/** The saved choice, or else the first of the phone's own languages that we have. */
function startingLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLanguage(saved)) return saved;
  } catch {
    // Storage is blocked, so use the phone's language.
  }
  return navigator.languages.map((tag) => tag.split('-')[0]).find(isLanguage) ?? 'en';
}

let current: Language = startingLanguage();
document.documentElement.lang = current;

export function setLanguage(language: Language): void {
  current = language;
  // Tells screen readers which voice to use.
  document.documentElement.lang = language;
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // The choice still applies until the app closes.
  }
  listeners.forEach((notify) => notify());
}

export function useLanguage(): Language {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => current,
  );
}

export const useStrings = (): Strings => all[useLanguage()];
