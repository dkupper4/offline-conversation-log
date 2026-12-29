import type { Language } from './i18n';

/** Today's date where the phone is. toISOString() would give the UTC date. */
export function localDate(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

// Browsers often have no Haitian Creole dates and would quietly use another language.
const HAITIAN_MONTHS = [
  'janvye',
  'fevriye',
  'mas',
  'avril',
  'me',
  'jen',
  'jiyè',
  'out',
  'septanm',
  'oktòb',
  'novanm',
  'desanm',
];

/** Formats YYYY-MM-DD for reading, without shifting it across time zones. */
export function formatDate(date: string, language: Language): string {
  if (language === 'ht') {
    const [year, month, day] = date.split('-').map(Number);
    return `${day} ${HAITIAN_MONTHS[month! - 1]} ${year}`;
  }
  return new Date(`${date}T00:00:00`).toLocaleDateString(language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
