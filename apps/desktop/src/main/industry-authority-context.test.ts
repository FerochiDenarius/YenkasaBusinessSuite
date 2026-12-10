import { describe, expect, it } from 'vitest';
import { IndustryAuthorityContext } from './industry-authority-context';
describe('industry authority context', () => {
  it('binds only an owned workspace and ready port', () => {
    const context = new IndustryAuthorityContext('a');
    expect(() => context.runtimeEnvironment('a')).toThrow();
    expect(() => context.authorityEnvironment('b')).toThrow();
    expect(() => context.bindPort('a', 0)).toThrow();
    context.bindPort('a', 8765);
    expect(context.runtimeEnvironment('a')).toEqual({
      ...context.authorityEnvironment('a'), YENKASA_IDENTITY_AUTHORITY_PORT: '8765',
    });
    expect(() => context.bindPort('a', 8766)).toThrow();
    context.close();
    expect(() => context.runtimeEnvironment('a')).toThrow();
    expect(() => context.authorityEnvironment('a')).toThrow();
  });
  it('rotates credentials between contexts', () => {
    expect(new IndustryAuthorityContext('a').authorityEnvironment('a'))
      .not.toEqual(new IndustryAuthorityContext('a').authorityEnvironment('a'));
  });
});
