/**
 * Static demo: the same app with no server.
 *
 * `VITE_STATIC_DEMO=1 vite build` swaps the network for a recording made from
 * a real MockAgent run (scripts/record-demo.mjs): start, a question, the answer,
 * a revert of step 3 with its two dependents, and a land. The UI state is
 * still the same pure fold, reduce() over the events; this file only decides
 * WHEN each recorded event reaches the log, so every action the visitor takes
 * releases the next recorded steps. Nothing is simulated that was not recorded.
 */
import type { PeripheraEvent } from '@periphera/core';
import type { LandResult, RevertPreview, RevertResult, Scenario, TreeNode } from './api';

export const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === '1';

interface Recording {
  scenarios: Scenario[];
  tree: TreeNode;
  previews: Record<string, RevertPreview>;
  diffs: Record<string, string>;
  revert: { taskId: string; scope: string; target: string; result: RevertResult };
  branches: { branches: string[]; suggested: string };
  land: { taskId: string; result: LandResult };
  events: PeripheraEvent[];
}

/** The gap between two released events: calm, and short enough to watch a whole run. */
const STEP_MS = 160;

let recording: Promise<Recording> | undefined;
function load(): Promise<Recording> {
  recording ??= fetch(`${import.meta.env.BASE_URL}demo/recording.json`).then((r) => r.json() as Promise<Recording>);
  return recording;
}

let deliver: ((e: PeripheraEvent) => void) | null = null;
let cursor = 0;
let releasing: Promise<void> = Promise.resolve();

/** The log store registers here instead of opening an EventSource. */
export function attachDemo(receive: (e: PeripheraEvent) => void) {
  deliver = receive;
  void load();
}

/** Release recorded events up to and including the first `type` at or after the cursor. */
function releaseThrough(rec: Recording, type: PeripheraEvent['type']): Promise<void> {
  const end = rec.events.findIndex((e, i) => i >= cursor && e.type === type);
  const upto = end === -1 ? rec.events.length - 1 : end;
  const run = async () => {
    while (cursor <= upto) {
      deliver?.(rec.events[cursor++]!);
      await new Promise((r) => setTimeout(r, STEP_MS));
    }
  };
  // Never two releases at once: queue behind the previous one.
  releasing = releasing.then(run);
  return releasing;
}

const NOT_RECORDED = 'This is a recorded demo: that step was not recorded. The full app runs it for real, locally.';

export const demoApi = {
  scenarios: async () => (await load()).scenarios.filter((s) => s.id === 'single'),
  async start(scenarioId: string) {
    const rec = await load();
    if (scenarioId !== 'single') throw new Error(NOT_RECORDED);
    void releaseThrough(rec, 'question.asked');
    return { sessionId: rec.events[0]!.sessionId };
  },
  async answer(_questionId: string, answer: string) {
    const rec = await load();
    const recorded = rec.events.find((e) => e.type === 'question.answered');
    const said = (recorded?.payload as { answer?: string } | undefined)?.answer;
    if (said && answer !== said) {
      throw new Error(`In this recorded demo the run continues with the recorded answer: “${said}”.`);
    }
    void releaseThrough(rec, 'run.finished');
    return { ok: true as const };
  },
  async review() {
    const rec = await load();
    void releaseThrough(rec, 'review.marked');
    return { ok: true as const };
  },
  tree: async () => (await load()).tree,
  health: async () => ({ ok: true as const, lastSeq: Infinity }),
  async revertPreview(_taskId: string, _scope: 'step' | 'file', target: string) {
    const p = (await load()).previews[target];
    if (!p) throw new Error(NOT_RECORDED);
    return p;
  },
  async revert(_taskId: string, scope: 'step' | 'file', target: string, checkpointIds: string[]): Promise<RevertResult> {
    const rec = await load();
    const p = rec.previews[target];
    const all = p ? p.targets.length + p.dependents.length : 0;
    if (scope !== rec.revert.scope || target !== rec.revert.target || checkpointIds.length !== all) {
      return { status: 'refused', revertId: 'demo', reason: 'The recorded demo only includes reverting step 3 together with its 2 later steps. The full app reverts any step or file, and restores.' };
    }
    void releaseThrough(rec, 'revert.applied');
    return rec.revert.result;
  },
  diff: async (checkpointId: string) => ({ diff: (await load()).diffs[checkpointId] ?? '' }),
  branches: async () => (await load()).branches,
  async land(_taskId: string, branch: string, newBranch: boolean): Promise<LandResult> {
    const rec = await load();
    if (!newBranch || branch !== rec.branches.suggested) {
      return { status: 'refused', landId: 'demo', files: [], reason: 'The recorded demo only lands on the suggested new branch. The full app lands wherever you pick.' };
    }
    void releaseThrough(rec, 'land.applied');
    return rec.land.result;
  },
};
