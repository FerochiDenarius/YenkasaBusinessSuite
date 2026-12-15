import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { languagePreferencePath, readLanguagePreference, saveLanguagePreference } from './language-preference';

describe('desktop language preference', () => {
  it('defaults to English and persists French independently of workspaces', () => {
    const profile = mkdtempSync(join(tmpdir(), 'yenkasa-language-'));
    const file = languagePreferencePath(profile);
    expect(readLanguagePreference(file)).toBe('en');
    saveLanguagePreference(file, 'fr');
    expect(readLanguagePreference(file)).toBe('fr');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ language: 'fr' });
    saveLanguagePreference(file, 'en');
    expect(readLanguagePreference(file)).toBe('en');
  });

  it('uses English for an unsupported saved value', () => {
    const profile = mkdtempSync(join(tmpdir(), 'yenkasa-language-'));
    const file = languagePreferencePath(profile);
    saveLanguagePreference(file, 'fr');
    writeFileSync(file, '{"language":"xx"}');
    expect(readLanguagePreference(file)).toBe('en');
  });
});
