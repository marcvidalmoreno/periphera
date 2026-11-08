import { beforeEach, describe, expect, it } from 'vitest';
import { currentUser, login, logout } from '../src/auth/session';

describe('fake session', () => {
  beforeEach(() => logout());

  it('logs in the placeholder user with the placeholder password', () => {
    expect(login('user@example.com', 'placeholder')).toBe(true);
    expect(currentUser.value?.name).toBe('Ada Example');
  });

  it('refuses anything else', () => {
    expect(login('user@example.com', 'wrong')).toBe(false);
    expect(currentUser.value).toBeNull();
  });
});
