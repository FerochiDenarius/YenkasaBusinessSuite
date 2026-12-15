export type SuiteLocale = 'en' | 'fr';

export function isSuiteLocale(value: unknown): value is SuiteLocale {
  return value === 'en' || value === 'fr';
}
