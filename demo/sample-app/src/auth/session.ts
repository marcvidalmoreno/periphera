/**
 * A fake auth module. No network, no real accounts: one placeholder user.
 * The password check is intentionally naive; this is demo code.
 */
import { ref } from 'vue';

export interface User {
  name: string;
  email: string;
  joinedAt: string; // ISO date
}

const PLACEHOLDER_USER: User = {
  name: 'Ada Example',
  email: 'user@example.com',
  joinedAt: '2025-03-14',
};

export const currentUser = ref<User | null>(null);

export function login(email: string, password: string): boolean {
  const ok = email === PLACEHOLDER_USER.email && password === 'placeholder';
  currentUser.value = ok ? PLACEHOLDER_USER : null;
  return ok;
}

export function signup(input: { name: string; email: string }): User {
  const user = { ...input, joinedAt: new Date().toISOString().slice(0, 10) };
  currentUser.value = user;
  return user;
}

export function logout(): void {
  currentUser.value = null;
}
