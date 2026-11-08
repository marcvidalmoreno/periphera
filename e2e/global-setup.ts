import { rmSync } from 'node:fs';
import path from 'node:path';

/**
 * Each e2e run starts from an empty log. Note: Playwright starts the web
 * servers BEFORE global setup, so we can't delete the database file the
 * server already has open (Windows would refuse). The tests instead scope
 * themselves to the session they start. We only clean the throwaway repos.
 */
export default function globalSetup() {
  for (const dir of ['repos', 'worktrees']) {
    try {
      rmSync(path.resolve('.periphera-e2e', dir), { recursive: true, force: true, maxRetries: 2 });
    } catch {
      // Still in use by the running server: harmless, they're just old demo copies.
    }
  }
}
