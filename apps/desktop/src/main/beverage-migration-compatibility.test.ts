import { describe, expect, it } from 'vitest';
import { assertBeverageMigrationCompatible } from './beverage-migration-compatibility';

describe('Beverage migration preflight', () => {
  it('rejects the installed 0002 backend before it can open an existing 0006 workspace', () => {
    expect(() => assertBeverageMigrationCompatible('0002_delivery', ['0006_cloud_delivery']))
      .toThrow('older than this workspace database (migration 0006_cloud_delivery)');
  });
  it('allows a signed 0006 backend to reopen existing 0006 data', () => {
    expect(() => assertBeverageMigrationCompatible('0006_cloud_delivery', ['0006_cloud_delivery']))
      .not.toThrow();
  });
});
