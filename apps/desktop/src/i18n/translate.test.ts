import { describe, expect, it } from 'vitest';
import { hasTranslation, translate } from './translate';

describe('shared interface translations', () => {
  it('translates shared industry labels and keeps English as the fallback', () => {
    expect(translate('School Management', 'fr')).toBe('Gestion scolaire');
    expect(translate('  Save and Continue  ', 'fr')).toBe('  Enregistrer et continuer  ');
    expect(translate('School Management', 'en')).toBe('School Management');
    expect(translate('Yenkasa Business Suite', 'fr')).toBe('Yenkasa Business Suite');
    expect(translate('Headquarters Owner Login', 'fr')).toBe('Connexion du propriétaire du siège');
    expect(translate('User-entered business name', 'fr')).toBe('User-entered business name');
  });

  it('does not mistake inherited object properties for French labels', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(translate(name, 'fr')).toBe(name);
      expect(hasTranslation(name)).toBe(false);
    }
  });
});
