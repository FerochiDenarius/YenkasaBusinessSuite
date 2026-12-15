import french from './fr.json';
import reviewed from './fr-core';
import type { SuiteLocale } from './locale';

const translations: Record<string, string> = { ...french, ...reviewed };

export function translate(text: string, language: SuiteLocale): string {
  if (language === 'en') return text;
  const key = text.trim();
  const translated = translations[key];
  if (!translated || translated === key) return text;
  return text.replace(key, translated);
}

export function hasTranslation(text: string): boolean {
  return Boolean(translations[text.trim()]);
}
