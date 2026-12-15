import french from './fr.json';
import reviewed from './fr-core';
import type { SuiteLocale } from './locale';

const translations: Record<string, string> = { ...french, ...reviewed };

export function translate(text: string, language: SuiteLocale): string {
  if (language === 'en') return text;
  const key = text.trim();
  if (!Object.prototype.hasOwnProperty.call(translations, key)) return text;
  const translated = translations[key];
  if (typeof translated !== 'string' || !translated || translated === key) return text;
  return text.replace(key, () => translated);
}

export function hasTranslation(text: string): boolean {
  const key = text.trim();
  return Object.prototype.hasOwnProperty.call(translations, key) && typeof translations[key] === 'string' && Boolean(translations[key]);
}
