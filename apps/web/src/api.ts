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

export const api = {
  scenarios: () => send<Scenario[]>('GET', '/api/scenarios'),
  start: (scenarioId: string, speed: number) =>
    send<{ sessionId: string }>('POST', `/api/scenarios/${scenarioId}/start`, { speed }),
  answer: (questionId: string, answer: string) =>
    send<{ ok: true }>('POST', `/api/questions/${encodeURIComponent(questionId)}/answer`, { answer }),
  review: (agentId: string) => send<{ ok: true }>('POST', `/api/agents/${encodeURIComponent(agentId)}/review`),
  tree: (sessionId: string) => send<TreeNode>('GET', `/api/sessions/${encodeURIComponent(sessionId)}/tree`),
  health: () => send<{ ok: true; lastSeq: number }>('GET', '/api/health'),
};
