import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { NewUserData } from './NewUserPage';

let validateNewUserData: (data: NewUserData, confirmPassword: string) => string;

const validUser: NewUserData = {
  fullName: 'Ama Mensah',
  username: 'ama.mensah',
  email: '',
  phone: '',
  role: 'HEADMASTER',
  staffId: '',
  position: '',
  department: '',
  password: 'secure-pass-1',
  active: true,
};

beforeAll(async () => {
  vi.stubGlobal('window', {
    desktopBridge: { apiBaseUrl: 'http://127.0.0.1:8765' },
  });
  ({ validateNewUserData } = await import('./NewUserPage'));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('new school user form validation', () => {
  it('accepts a valid user and optional email', () => {
    expect(validateNewUserData(validUser, validUser.password)).toBe('');
  });

  it('requires full name and a supported role identifier', () => {
    expect(
      validateNewUserData({ ...validUser, fullName: ' ' }, validUser.password),
    ).toBe('Full name is required.');
    expect(
      validateNewUserData(
        { ...validUser, role: 'UNSUPPORTED_ROLE' },
        validUser.password,
      ),
    ).toBe('Please select a supported user role.');
  });

  it('rejects malformed usernames and email addresses', () => {
    expect(
      validateNewUserData(
        { ...validUser, username: 'bad name' },
        validUser.password,
      ),
    ).toContain('Username must contain');
    expect(
      validateNewUserData(
        { ...validUser, email: 'not-an-email' },
        validUser.password,
      ),
    ).toBe('Enter a valid email address.');
  });

  it('enforces password length and confirmation', () => {
    expect(
      validateNewUserData({ ...validUser, password: 'short' }, 'short'),
    ).toBe('Password must contain at least 8 characters.');
    expect(validateNewUserData(validUser, 'different-password')).toBe(
      'Passwords do not match.',
    );
  });
});
