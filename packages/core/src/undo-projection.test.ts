import { describe, expect, it } from 'vitest';
import type { NewEvent } from './events.js';
import {
  checkpointsOf,
  isLive,
  lastUndoableStep,
  latestCheckpoint,
  liveSteps,
  project,
  projectUntil,
} from './reduce.js';
import { A, T, ev, spawn, stamp } from './test-helpers.js';

/** A checkpoint event: n = 0 is the baseline, then one per write or revert. */
function cp(n: number, kind: 'baseline' | 'write' | 'revert', label = `step ${n}`, files = [`f${n}.ts`]): NewEvent {
  return ev(
    'checkpoint.created',
    { checkpointId: `cp${n}`, n, ref: `refs/handshake/${T}/${n}`, commit: `c${n}`, kind, label, files },
    kind === 'write' ? A : null,
  );
}

const run = (outcome?: 'done'): NewEvent[] => [
  ev('run.started', { runId: 'run-1', runtime: 'mock' }, null),
  ...(outcome ? [ev('run.finished', { runId: 'run-1', outcome }, null)] : []),
];

const fiveSteps = [spawn(), cp(0, 'baseline', 'As the agent found it', []), cp(1, 'write'), cp(2, 'write'), cp(3, 'write'), cp(4, 'write'), cp(5, 'write')];

describe('undo in the projection', () => {
  it('numbers steps among writes only, and keeps the order per task', () => {
    const s = project(stamp(fiveSteps));
    const all = checkpointsOf(s, T);
    expect(all.map((c) => c.n)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(all.map((c) => c.step)).toEqual([undefined, 1, 2, 3, 4, 5]);
    expect(s.checkpoints.cp0!.agentId).toBeUndefined(); // the baseline is nobody's write
    expect(s.checkpoints.cp3!.agentId).toBe(A);
    expect(latestCheckpoint(s, T)!.id).toBe('cp5');
  });

  it('marks the steps a revert took back, and the revert checkpoint remembers them', () => {
    const s = project(
      stamp([
        ...fiveSteps,
        ev('revert.requested', { revertId: 'r1', scope: 'step', target: 'cp3', checkpointIds: ['cp3', 'cp4', 'cp5'] }, null),
        cp(6, 'revert', 'Reverted step 3 and 2 later steps', ['f3.ts', 'f4.ts', 'f5.ts']),
        ev('revert.applied', { revertId: 'r1', checkpointId: 'cp6' }, null),
      ]),
    );
    expect(liveSteps(s, T).map((c) => c.step)).toEqual([1, 2]);
    expect(s.checkpoints.cp6!.reverts).toEqual(['cp3', 'cp4', 'cp5']);
    expect(s.reverts.r1).toMatchObject({ status: 'applied', checkpointId: 'cp6' });
  });

  it('a restore (reverting the revert) brings the steps back', () => {
    const s = project(
      stamp([
        ...fiveSteps,
        ev('revert.requested', { revertId: 'r1', scope: 'step', target: 'cp5', checkpointIds: ['cp5'] }, null),
        cp(6, 'revert'),
        ev('revert.applied', { revertId: 'r1', checkpointId: 'cp6' }, null),
        ev('revert.requested', { revertId: 'r2', scope: 'step', target: 'cp6', checkpointIds: ['cp6'] }, null),
        cp(7, 'revert'),
        ev('revert.applied', { revertId: 'r2', checkpointId: 'cp7' }, null),
      ]),
    );
    expect(isLive(s, 'cp5')).toBe(true);
    expect(isLive(s, 'cp6')).toBe(false);
    expect(liveSteps(s, T)).toHaveLength(5);
  });

  it('a refused revert changes nothing but says why', () => {
    const s = project(
      stamp([
        ...fiveSteps,
        ev('revert.requested', { revertId: 'r1', scope: 'file', target: 'f3.ts', checkpointIds: ['cp3'] }, null),
        ev('revert.refused', { revertId: 'r1', reason: 'f3.ts changed since' }, null),
      ]),
    );
    expect(liveSteps(s, T)).toHaveLength(5);
    expect(s.reverts.r1).toMatchObject({ status: 'refused', reason: 'f3.ts changed since' });
  });

  it('u targets the newest live step, and waits while the task is running', () => {
    const running = project(stamp([...run(), ...fiveSteps]));
    expect(lastUndoableStep(running, [T])).toBeUndefined();

    const finished = project(
      stamp([
        ...run('done'),
        ...fiveSteps,
        ev('revert.requested', { revertId: 'r1', scope: 'step', target: 'cp5', checkpointIds: ['cp5'] }, null),
        cp(6, 'revert'),
        ev('revert.applied', { revertId: 'r1', checkpointId: 'cp6' }, null),
      ]),
    );
    // Step 5 is already undone, so the next `u` takes step 4: like Ctrl+Z, not a toggle.
    expect(lastUndoableStep(finished, [T])!.step).toBe(4);
  });

  it('records a land and its outcome', () => {
    const s = project(
      stamp([
        ...fiveSteps,
        ev('land.requested', { landId: 'l1', branch: 'periphera/demo', newBranch: true, checkpointId: 'cp5' }, null),
        ev('land.applied', { landId: 'l1', branch: 'periphera/demo', commit: 'abc123' }, null),
        ev('land.requested', { landId: 'l2', branch: 'main', newBranch: false, checkpointId: 'cp5' }, null),
        ev('land.refused', { landId: 'l2', reason: 'conflicts', files: ['f3.ts'] }, null),
      ]),
    );
    expect(s.lands.l1).toMatchObject({ status: 'applied', commit: 'abc123', taskId: T });
    expect(s.lands.l2).toMatchObject({ status: 'refused', files: ['f3.ts'] });
  });

  it('projectUntil shows the state right after a given event', () => {
    const events = stamp(fiveSteps);
    const atStep3 = projectUntil(events, events[4]!.seq);
    expect(liveSteps(atStep3, T).map((c) => c.step)).toEqual([1, 2, 3]);
    expect(atStep3.sessions).toEqual({}); // no session.created in this log
    expect(atStep3.lastSeq).toBe(events[4]!.seq);
  });
});
