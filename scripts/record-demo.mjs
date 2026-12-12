// Records the static demo: drives a real server (MockAgent only) through one run
// (start, a question, answer, revert, land) and saves the event log plus the few
// server answers the UI asks for into apps/web/public/demo/recording.json.
// Usage: PERIPHERA_PORT=4319 PERIPHERA_DATA_DIR=.periphera-demo-rec pnpm --filter @periphera/server start
//        node scripts/record-demo.mjs http://localhost:4319
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:4319';
const get = async (u) => (await fetch(base + u)).json();
const post = async (u, body) => {
  const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  return { status: r.status, body: await r.json() };
};
const until = async (fn, what) => {
  for (let i = 0; i < 600; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('timeout: ' + what);
};

const { sessionId } = (await post('/api/scenarios/single/start', { speed: 0.05 })).body;
const q = await until(async () => (await get('/api/events')).find((e) => e.type === 'question.asked'), 'question');
const questionId = q.payload.id ?? q.payload.questionId;
console.log('question', questionId, JSON.stringify(q.payload).slice(0, 200));
console.log('answer', (await post(`/api/questions/${encodeURIComponent(questionId)}/answer`, { answer: 'Yes, accept it' })).status);
await until(async () => (await get('/api/events')).some((e) => e.type === 'agent.finished' || e.type === 'run.finished'), 'finish');
await new Promise((r) => setTimeout(r, 1500));
let events = await get('/api/events');
console.log([...new Set(events.map((e) => e.type))].join(' '));
const cps = events.filter((e) => e.type === 'checkpoint.created');
const taskId = cps[0].taskId;
console.log('checkpoints', cps.length, JSON.stringify(cps[1].payload).slice(0, 300));
const agentId = events.find((e) => e.type === 'agent.spawned').agentId;
console.log('review', (await post(`/api/agents/${encodeURIComponent(agentId)}/review`)).status);
const writes = cps.filter((c) => c.payload.kind === 'write');
const scenarios = await get('/api/scenarios');
const tree = await get(`/api/sessions/${sessionId}/tree`);
const enc = encodeURIComponent;
const previews = {};
for (const c of writes) previews[c.payload.checkpointId] = await get(`/api/tasks/${taskId}/revert-preview?scope=step&target=${enc(c.payload.checkpointId)}`);
const diffs = {};
for (const c of cps) diffs[c.payload.checkpointId] = (await get(`/api/checkpoints/${enc(c.payload.checkpointId)}/diff`)).diff;

// The one revert the demo offers: step 3 and the two later steps that depend on it.
const step3 = writes[2].payload.checkpointId;
const p3 = previews[step3];
const ids = [...p3.targets, ...p3.dependents].map((x) => x.id);
const revert = { taskId, scope: 'step', target: step3, result: (await post(`/api/tasks/${taskId}/revert`, { scope: 'step', target: step3, checkpointIds: ids })).body };
console.log('revert', JSON.stringify(revert.result));
const branches = await get(`/api/tasks/${taskId}/branches`);
const land = { taskId, result: (await post(`/api/tasks/${taskId}/land`, { branch: branches.suggested, newBranch: true })).body };
console.log('land', JSON.stringify(land.result));
await new Promise((r) => setTimeout(r, 1000));
events = await get('/api/events');
mkdirSync('apps/web/public/demo', { recursive: true });
writeFileSync('apps/web/public/demo/recording.json', JSON.stringify({ sessionId, scenarios, tree, previews, diffs, revert, branches, land, events }));
console.log('saved', events.length, 'events', [...new Set(events.map((e) => e.type))].join(' '));
