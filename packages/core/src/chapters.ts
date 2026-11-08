/**
 * Chapters: chunk raw activity into a few readable lines (BRIEF §3 principle 8).
 *
 * A log line per file read is noise. Working memory holds a handful of chunks,
 * so the activity drawer shows chapters like:
 *
 *     Explored src/auth: 14 files read, 0 changed
 *     Edited src/components: 3 files changed, 5 read · step "Add validator"
 *     Tests: 4 passed, 1 failed
 *     Asked: Mock the email check or call the API? → You chose "mock"
 *
 * Rule: consecutive reads/writes form ONE activity chapter. Anything a human
 * would call a milestone (plan, test run, question, error, finish) closes it
 * and gets its own chapter. A ticked plan step closes the chapter and is
 * attached to it (`step`), instead of costing a line of its own.
 */
import type { PeripheraEvent } from './events.js';

export type ChapterKind = 'activity' | 'plan' | 'test' | 'question' | 'error' | 'notice' | 'state';
export type ChapterTone = 'neutral' | 'good' | 'warning' | 'critical' | 'accent';

export interface Chapter {
  id: string;
  kind: ChapterKind;
  title: string;
  /** Secondary line(s), shown only when the chapter is expanded. */
  detail: string[];
  tone: ChapterTone;
  startSeq: number;
  endSeq: number;
  startTs: string;
  endTs: string;
  filesRead: string[];
  filesWritten: string[];
  /** The plan step this chapter completed, if any. Shown as a quiet suffix. */
  step?: string;
}

/** The folder a path lives in, e.g. "src/components/Form.vue" → "src/components". */
export function folderOf(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/');
  return parts.length > 1 ? parts.slice(0, -1).join('/') : '.';
}

/** The folder most of these paths share; "src/forms and 2 more" when they spread. */
export function dominantFolder(paths: string[]): string {
  if (paths.length === 0) return '.';
  const counts = new Map<string, number>();
  for (const p of paths) counts.set(folderOf(p), (counts.get(folderOf(p)) ?? 0) + 1);
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const [top] = sorted[0]!;
  return sorted.length > 1 ? `${top} and ${sorted.length - 1} more` : top;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function activityTitle(read: string[], written: string[]): string {
  if (written.length === 0) {
    return `Explored ${dominantFolder(read)}: ${plural(read.length, 'file')} read, 0 changed`;
  }
  const changed = `${plural(written.length, 'file')} changed`;
  const alsoRead = read.length ? `, ${read.length} read` : '';
  return `Edited ${dominantFolder(written)}: ${changed}${alsoRead}`;
}

/**
 * Build the chapters for one agent. `events` may contain every event in the
 * log; only this agent's events (and answers to its questions) are used.
 */
export function chaptersFor(events: readonly PeripheraEvent[], agentId: string): Chapter[] {
  const chapters: Chapter[] = [];
  const questionChapter = new Map<string, Chapter>();
  const planText = new Map<string, string>();
  let open: Chapter | null = null;
  let nowLines: string[] = [];

  const start = (e: PeripheraEvent, kind: ChapterKind, title: string, tone: ChapterTone = 'neutral'): Chapter => ({
    id: `ch-${e.seq}`,
    kind,
    title,
    detail: [],
    tone,
    startSeq: e.seq,
    endSeq: e.seq,
    startTs: e.ts,
    endTs: e.ts,
    filesRead: [],
    filesWritten: [],
  });

  const closeActivity = (stepText?: string) => {
    if (!open) return;
    open.title = activityTitle(open.filesRead, open.filesWritten);
    if (stepText) open.step = stepText;
    // Keep the agent's own "now" sentences as the expandable detail.
    open.detail = [...new Set(nowLines)];
    chapters.push(open);
    open = null;
    nowLines = [];
  };

  for (const e of events) {
    // Answers come from the human; match them by question id, not agent id.
    if (e.type === 'question.answered' || e.type === 'question.defaulted' || e.type === 'question.withdrawn') {
      const ch = questionChapter.get(e.payload.questionId);
      if (ch && ch.tone === 'accent') {
        ch.tone = 'neutral';
        ch.endSeq = e.seq;
        ch.endTs = e.ts;
        ch.title +=
          e.type === 'question.answered'
            ? ` → You chose "${e.payload.answer}"`
            : e.type === 'question.defaulted'
              ? ` → No answer in time: took the recommended "${e.payload.answer}" (labelled as an assumption)`
              : ` → Withdrawn: ${e.payload.reason}`;
      }
      continue;
    }
    if (e.agentId !== agentId) continue;

    switch (e.type) {
      case 'agent.now_changed':
        if (open) nowLines.push(e.payload.now);
        else nowLines = [e.payload.now];
        break;

      case 'file.read':
      case 'file.written': {
        if (!open) open = start(e, 'activity', '');
        open.endSeq = e.seq;
        open.endTs = e.ts;
        const list = e.type === 'file.read' ? open.filesRead : open.filesWritten;
        if (!list.includes(e.payload.path)) list.push(e.payload.path);
        if (e.type === 'file.written' && e.payload.intent) nowLines.push(e.payload.intent);
        break;
      }

      case 'plan.proposed': {
        closeActivity();
        for (const s of e.payload.steps) planText.set(s.id, s.text);
        const ch = start(e, 'plan', `Proposed a plan: ${plural(e.payload.steps.length, 'step')}`);
        ch.detail = e.payload.steps.map((s, i) => `${i + 1}. ${s.text}`);
        chapters.push(ch);
        break;
      }

      case 'plan.step_ticked': {
        const text = planText.get(e.payload.stepId) ?? e.payload.stepId;
        const last = chapters.at(-1);
        if (open) closeActivity(text);
        else if (last && !last.step && last.kind !== 'plan') last.step = text;
        else chapters.push(start(e, 'plan', `Finished step "${text}"`));
        break;
      }

      case 'plan.drift': {
        closeActivity();
        chapters.push(start(e, 'notice', `Left the plan: ${e.payload.reason}`, 'warning'));
        break;
      }

      case 'test.ran': {
        closeActivity();
        const { passed, failed } = e.payload;
        const ch = start(e, 'test', `Tests: ${passed} passed, ${failed} failed`, failed ? 'critical' : 'good');
        ch.detail = [e.payload.summary];
        chapters.push(ch);
        break;
      }

      case 'question.asked': {
        closeActivity();
        const ch = start(e, 'question', `Asked: ${e.payload.text}`, 'accent');
        ch.detail = [
          `Options: ${e.payload.options.join(' / ')}`,
          `Recommended: ${e.payload.recommended} · cost if wrong: ${e.payload.costIfWrong}`,
        ];
        chapters.push(ch);
        questionChapter.set(e.payload.questionId, ch);
        break;
      }

      case 'error.flagged': {
        closeActivity();
        const ch = start(e, 'error', `Error: ${e.payload.message}`, 'critical');
        if (e.payload.undo) ch.detail = [`Undo: ${e.payload.undo}`];
        chapters.push(ch);
        break;
      }

      case 'rule.notice':
        closeActivity();
        chapters.push(start(e, 'notice', e.payload.text));
        break;

      case 'agent.state_changed': {
        const to = e.payload.to;
        if (to === 'done_unreviewed' || to === 'done' || to === 'blocked') {
          closeActivity();
          const title =
            to === 'blocked'
              ? `Blocked${e.payload.reason ? `: ${e.payload.reason}` : ''}`
              : `Finished${e.payload.reason ? `: ${e.payload.reason}` : ''}`;
          chapters.push(start(e, 'state', title, to === 'blocked' ? 'critical' : 'good'));
        }
        break;
      }

      default:
        break;
    }
  }
  closeActivity();
  return chapters;
}
