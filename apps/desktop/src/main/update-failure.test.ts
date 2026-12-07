import { describe, expect, it } from 'vitest';
import { classifyUpdateFailure } from './update-failure';

describe('update failure classification', () => {
  it.each([
    ['ERR_UPDATER_INVALID_SIGNATURE', 'download', 'SIGNATURE_INVALID'],
    ['ERR_CHECKSUM_MISMATCH', 'download', 'HASH_MISMATCH'],
    ['ERR_UPDATER_CHECKSUM_MISMATCH', 'download', 'HASH_MISMATCH'],
    ['ENOSPC', 'download', 'DISK_SPACE'],
    ['EACCES', 'download', 'ACCESS_DENIED'],
    ['EPERM', 'installer_handoff', 'ACCESS_DENIED'],
    ['ECONNRESET', 'download', 'NETWORK'],
    ['HTTP_ERROR_503', 'check_feed', 'HTTP_ERROR'],
    ['', 'backend_shutdown', 'BACKEND_FAILURE'],
    ['', 'backend_recovery', 'BACKEND_FAILURE'],
    ['', 'installer_handoff', 'HANDOFF_FAILURE'],
    ['', 'download', 'UNKNOWN'],
  ])('classifies %s at %s as %s without leaking raw details', (code, stage, expected) => {
    const error = Object.assign(new Error('private-token-123'), { code });
    const result = classifyUpdateFailure(error, stage);
    expect(result.code).toBe(expected);
    expect(result.message).not.toContain('private-token-123');
  });
  it('distinguishes manifest signature failure from Windows signature failure', () => {
    const manifest = classifyUpdateFailure(new Error('The release signature could not be verified.'), 'check_manifest');
    const windows = classifyUpdateFailure({ code: 'ERR_UPDATER_INVALID_SIGNATURE' }, 'download');
    expect(manifest.code).toBe('SIGNATURE_INVALID');
    expect(windows.code).toBe('SIGNATURE_INVALID');
    expect(manifest.message).not.toBe(windows.message);
  });
  it('recognizes authenticated installer hash and size failures', () => {
    for (const message of [
      'The downloaded installer does not match the authenticated release hashes.',
      'The downloaded installer size does not match the authenticated release.',
    ]) expect(classifyUpdateFailure(new Error(message), 'verify_installer_hashes').code).toBe('HASH_MISMATCH');
  });
  it('handles missing errors safely', () => {
    expect(classifyUpdateFailure(null, 'download').code).toBe('UNKNOWN');
  });
});

it('classifies a fetch connection error using its nested cause', () => {
  const cause = Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' });
  const error = new TypeError('fetch failed', { cause });
  expect(classifyUpdateFailure(error, 'check_manifest')).toMatchObject({ code: 'NETWORK' });
});
