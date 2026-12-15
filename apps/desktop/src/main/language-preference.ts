import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isSuiteLocale, type SuiteLocale } from '../i18n/locale';

export function languagePreferencePath(userDataPath: string): string {
  return join(userDataPath, 'language-preference.json');
}

export function readLanguagePreference(file: string): SuiteLocale {
  try {
    const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (value && typeof value === 'object' && 'language' in value && isSuiteLocale(value.language)) {
      return value.language;
    }
  } catch { /* First launch or an unreadable preference uses English. */ }
  return 'en';
}

export function saveLanguagePreference(file: string, language: SuiteLocale): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, JSON.stringify({ language }), { encoding: 'utf8', mode: 0o600 });
  renameSync(temporary, file);
}
