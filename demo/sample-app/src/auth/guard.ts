import { currentUser } from './session';

/** True when someone is logged in. Views call this before showing private data. */
export function isAuthenticated(): boolean {
  return currentUser.value !== null;
}
