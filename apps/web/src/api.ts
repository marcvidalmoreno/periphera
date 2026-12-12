/**
 * Commands the UI can send. Each one becomes an event on the server; the UI
 * never updates itself optimistically. It waits for the event to come back
 * through the stream (one log, many views).
 */

export interface Scenario {
  id: string;
  title: string;
  description: string;
  scripts: string[];
}

export interface TreeNode {
  name: string;
  path: string;
  lines?: number;
  children?: TreeNode[];
}

async function send<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `${res.status} ${res.statusText}`);
  return data as T;
}

/** What reverting would take back, and which later steps depend on it (server: undo.ts). */
export interface RevertPreview {
  taskId: string;
  scope: 'step' | 'file';
  target: string;
  targets: { id: string; step?: number; label: string; files: string[] }[];
  dependents: {
    id: string;
    step: number;
    label: string;
    path: string;
    sentence: string;
    reasons: { kind: 'rewrites' | 'uses'; confidence: 'verified' | 'inferred' }[];
  }[];
  applies: { withDependents: boolean; alone: boolean };
  conflicts: { withDependents: string[]; alone: string[] };
  running: boolean;
}

export type RevertResult =
  | { status: 'applied'; revertId: string; checkpointId: string }
  | { status: 'refused'; revertId: string; reason: string };

export type LandResult =
  | { status: 'applied'; landId: string; branch: string; commit: string }
  | { status: 'refused'; landId: string; reason: string; files: string[] };

import { demoApi, STATIC_DEMO } from './demo';

const enc = encodeURIComponent;

const liveApi = {
  scenarios: () => send<Scenario[]>('GET', '/api/scenarios'),
  start: (scenarioId: string, speed: number) =>
    send<{ sessionId: string }>('POST', `/api/scenarios/${scenarioId}/start`, { speed }),
  answer: (questionId: string, answer: string) =>
    send<{ ok: true }>('POST', `/api/questions/${encodeURIComponent(questionId)}/answer`, { answer }),
  review: (agentId: string) => send<{ ok: true }>('POST', `/api/agents/${encodeURIComponent(agentId)}/review`),
  tree: (sessionId: string) => send<TreeNode>('GET', `/api/sessions/${encodeURIComponent(sessionId)}/tree`),
  health: () => send<{ ok: true; lastSeq: number }>('GET', '/api/health'),

  // Undo (Phase 2)
  revertPreview: (taskId: string, scope: 'step' | 'file', target: string) =>
    send<RevertPreview>('GET', `/api/tasks/${enc(taskId)}/revert-preview?scope=${scope}&target=${enc(target)}`),
  revert: (taskId: string, scope: 'step' | 'file', target: string, checkpointIds: string[]) =>
    sendResult<RevertResult>('POST', `/api/tasks/${enc(taskId)}/revert`, { scope, target, checkpointIds }),
  diff: (checkpointId: string) => send<{ diff: string }>('GET', `/api/checkpoints/${enc(checkpointId)}/diff`),
  branches: (taskId: string) => send<{ branches: string[]; suggested: string }>('GET', `/api/tasks/${enc(taskId)}/branches`),
  land: (taskId: string, branch: string, newBranch: boolean) =>
    sendResult<LandResult>('POST', `/api/tasks/${enc(taskId)}/land`, { branch, newBranch }),
};

/**
 * Like send(), but a 409 with a `status` body is an answer, not an error:
 * "refused, and here is why" is something the UI shows calmly.
 */
async function sendResult<T>(method: 'POST', url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
  if (res.ok || (res.status === 409 && data.status)) return data as T;
  throw new Error(data.error ?? `${res.status} ${res.statusText}`);
}

/** In the static demo build the same calls are answered from a recording (demo.ts). */
export const api: typeof liveApi = STATIC_DEMO ? (demoApi as unknown as typeof liveApi) : liveApi;
