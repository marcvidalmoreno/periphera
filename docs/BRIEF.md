# Periphera — kickoff brief for Claude Code

> Save this as `docs/BRIEF.md` and the concept report as `docs/CONCEPT.md`, then say "read docs/BRIEF.md and start". It is long on purpose: it is the contract for the whole project.

---

## 0. Start here

1. **Enter plan mode.** Do not write code yet.
2. Read this brief end to end, then `docs/CONCEPT.md` for the reasoning behind each choice (this brief wins if they disagree). Then check the current docs for the Claude Agent SDK (TypeScript) and confirm the APIs named in §5 still exist under those names. Label what you confirm as *verified*, what you assume as *inferred*.
3. Reply with: (a) a one-page plan for **Phase 1 + the /lab route only** (§10, §11), (b) the 3 decisions you need from me, each with your recommended answer, (c) anything in this brief you think is wrong.
4. After I approve, build Phase 1 and /lab, then **stop** and hand back with the checklist in §15.

---

## 1. How we work together (the handshake, applied to you)

I'm Marc, a UX designer who also builds (PHP/Symfony, Twig, Vue, CSS, design systems, data viz). I prefer calm, simple interfaces. Justify UI choices in human terms: attention, cognitive load, Gestalt, perceived speed. Skip UX basics.

Follow these rules while building this project. They are the same rules the product enforces on its own agents:

- **Confidence.** When you state a fact about an API, a library or the code, tag it *verified* (you checked), *inferred* (reasoned from evidence) or *guessed*. Say the basis in a few words.
- **Error cost sets the action.**
  - Low cost (local, reversible, inside the task): act, and state your assumption in one line.
  - Medium cost (touches several modules, changes a data model, adds a dependency): ask **one** question, with your recommended answer.
  - High cost (deletes data, rewrites history, touches anything outside this repo, network calls to third parties, secrets): ask before doing anything.
- **Errors.** Flag your own mistakes immediately and say how to undo each change.
- **Rule changes.** If one of these rules changes what you do, say so in one line.
- **Stop points.** Work alone on mechanical tasks; show a plan before wide changes; always ask before anything public or irreversible (git push, publishing, deploying).
- **Not asked for.** End each hand-back with a list titled "Not asked for": every change I didn't request, one line each with the reason.
- **Test checklist.** End finished work with a short numbered checklist I can click through.
- **Data.** Never use real personal or production data. Use the demo repo and mock data in §12. Aggregate counts only in logs and screenshots.
- **Short updates.** Plain words. At most one question per message.

---

## 2. The product in one paragraph

**Periphera** is a portfolio piece and a research playground: an exploration of how to build agentic and interactive systems with AI in a symbiotic, intuitive way (think Licklider's man-computer symbiosis, 1960: each side does what it is best at). Favour clear, inspectable ideas over production completeness.

Concretely, it is a local-first web app for supervising coding agents. You see what each agent is touching (a live map of the code and of the running UI), you set how much it may do alone (an autonomy dial expressed as *your available time*), and every change can be undone in one move (automatic checkpoints, a scrubbable timeline, scoped revert). It runs several agents in parallel and routes **your attention**, the scarcest resource, to the few decisions that need a human. Chat is the delegation channel; responsibility lives in a separate supervision surface.

The name comes from peripheral awareness (calm technology). The spine is the **human–AI handshake**: the person and the AI agree on how they work together, so trust matches what the AI can really do and the human stays in control.

---

## 3. Principles (each must be testable)

1. **Glance in 3 seconds.** From the main screen, I can tell what is running, waiting, changed, failed, needs approval and is unverified, without scrolling or clicking.
2. **One moving thing.** Only one state animates: *waiting on you*. Everything else is static. Motion is the strongest pre-attentive cue; spend it once.
3. **Six states only** per agent: Planning, Working, Waiting on you, Blocked, Done (unreviewed), Done. Each has a shape + colour + word. Never colour alone.
4. **Undo before action.** Every agent write creates a labelled checkpoint *before* it lands. Nothing leaves the sandbox except through **Land**, which is always a human action.
5. **Interruptions are priced.** Every tool call is scored by error cost; the score decides act / ask / stop. Hard gates (§8) can never be dialled away.
6. **Confidence is visible.** Claims, diff hunks and test results carry verified / inferred / guessed. Guessed hunks have a dotted outline.
7. **One log, many views.** An append-only event log is the single source of truth. Every UI region is a projection of it. User commands are events too.
8. **Calm by default.** Collapsed by default, progressive disclosure, chunked activity ("Explored auth: 14 files read, 0 changed"), no spinners where a progress count is possible.
9. **Review capacity is a limit.** Unreviewed changes ("review debt") apply backpressure: past a threshold, new agent runs queue instead of starting.

---

## 4. Users and jobs

Primary user: a solo designer-developer or a small team lead with fragmented time.

Jobs, by frequency:
1. **Delegate** a task with a clear contract.
2. **Glance** at the state of everything.
3. **Decide** the few questions that need a human (each with a recommended answer).
4. **Recover**: undo a hunk, step, file, task, or "everything agent X did in /auth".

---

## 5. Architecture and stack (proposed; confirm in plan mode)

```
Agent runtime (Claude Agent SDK | MockAgent)
      │ tool call
      ▼
Handshake engine ── scores cost → act | ask | stop  (reads handshake.yaml)
      │ if allowed
      ▼
Worktree + sandbox ── checkpoint on every write; Land = only exit
      │
      └──► all three append events ──► Event log (SQLite, append-only)
                                              │ SSE stream
                                              ▼
                              Vue app: rail · code map · time river · inbox
                                              │ user commands (answer, revert, dial)
                                              └──► appended as events
```

- **Monorepo** with pnpm workspaces: `apps/server`, `apps/web`, `packages/core` (shared types, event schema, cost scorer — pure, unit-tested).
- **Server:** Node + TypeScript (Fastify or Hono — your call, justify in one line). SSE for the event stream, REST for commands.
- **Agent runtime:** Claude Agent SDK for TypeScript (*inferred*: it exposes a per-tool-call permission callback and pre/post tool hooks — verify the current names). The handshake engine plugs in there. If the SDK cannot gate a call the way we need, fall back to spawning the Claude Code CLI in headless mode with streaming JSON output — tell me before switching.
- **MockAgent:** an implementation of the same runtime interface that replays recorded event scripts with realistic timing. The whole UI must be buildable and testable with MockAgent only. No tokens spent for UI work.
- **Storage:** SQLite (better-sqlite3 or similar). Tables: `events` (append-only), plus projection tables you can rebuild from events.
- **Isolation:** one git worktree per task. Checkpoints as commits on hidden refs (`refs/handshake/<task>/<n>`), never on my branches. Land = merge or cherry-pick into a branch I choose, after a confirm.
- **Front end:** Vue 3 + Vite + TypeScript, Pinia, D3 (treemap, timeline). No heavy UI kit; build a small token-based component set.
- **Tests:** Vitest for core and server; Playwright for 3–5 key flows using MockAgent.

---

## 6. Domain model (sketch — refine it)

```ts
type AgentState = 'planning' | 'working' | 'waiting' | 'blocked' | 'done_unreviewed' | 'done';
type Confidence = 'verified' | 'inferred' | 'guessed';
type Reversibility = 'reversible' | 'recoverable' | 'irreversible';
type Decision = 'act' | 'ask' | 'stop';
type Mode = 'pair' | 'check_in' | 'big_stuff' | 'show_at_end' | 'away';

interface Session { id; name; repoPath; createdAt; status: 'active'|'paused'|'archived'; summary: string /* "where we left off" */ }
interface Task    { id; sessionId; title; worktreePath; baseRef; mode: Mode; parentTaskId?: string }
interface Agent   { id; taskId; role: 'lead'|'worker'; model: string; colorToken: string; state: AgentState; now: string /* one present-tense sentence */ }
interface Checkpoint { id; taskId; agentId; ref: string; stepId; label: string /* intent */; files: string[]; createdAt }
interface ActionScore { reversibility: Reversibility; blastRadius: number /* files + dependents */; visibility: 'local'|'shared'|'public'; cost: 'low'|'medium'|'high'; decision: Decision; rule: string /* why, one line */ }
interface Question { id; agentId; text; options: string[]; recommended: string; costIfWrong: 'low'|'medium'|'high'; blocks: number /* steps waiting */; timeoutSec?: number; appliesTo?: string[] /* other agent ids */ }
```

---

## 7. Event schema (append-only)

Every event: `{ id, ts, sessionId, taskId?, agentId?, type, payload }`. Start with:

`session.created` · `task.created` · `agent.spawned` · `agent.state_changed` · `agent.now_changed` · `plan.proposed` · `plan.step_ticked` · `plan.drift` · `tool.requested` · `tool.scored` · `tool.allowed` · `tool.denied` · `file.read` · `file.written` · `checkpoint.created` · `question.asked` · `question.answered` · `question.defaulted` · `rule.notice` · `error.flagged` · `revert.requested` · `revert.applied` · `land.requested` · `land.applied` · `mode.changed` · `handshake.updated` · `review.marked`

Rule: **the UI never holds state the log cannot rebuild** (except ephemeral view state like hover and zoom).

---

## 8. The handshake engine

### 8.1 `handshake.yaml` (per repo, versioned)

```yaml
version: 1
mode: big_stuff            # pair | check_in | big_stuff | show_at_end | away
interruptions_per_hour: 4
review_debt_limit: 5        # unreviewed changes before new runs queue
confidence:
  label_claims: true
  outline_guessed_hunks: true
areas:                      # "autonomy paint"
  - path: "docs/**"
    autonomy: free
  - path: "src/auth/**"
    autonomy: always_ask
  - path: "migrations/**"
    autonomy: locked
hard_gates:                 # never removable by mode
  - git_push
  - deploy
  - delete_outside_worktree
  - db_migration
  - secrets_access
  - network
  - package_install
defaults:
  question_timeout_sec: 900   # reversible questions only; then take recommended + label assumption
```

### 8.2 Cost scoring (pure function in `packages/core`)

- **Reversibility:** reversible (inside worktree) → 0 · recoverable → 1 · irreversible → 3
- **Blast radius:** files touched + direct dependents: 1–2 → 0 · 3–10 → 1 · >10 → 2
- **Visibility:** local → 0 · shared (branch, PR) → 2 · public (push, deploy, publish) → 3
- **Area paint** overrides: `free` lowers by one level, `always_ask` forces ask, `locked` forces stop.
- Sum → `low` (0–1), `medium` (2–3), `high` (≥4). Hard gates → always `stop` regardless.

Decision by mode:

| Mode | low | medium | high |
|---|---|---|---|
| pair | ask | ask | stop |
| check_in | act | ask | stop |
| big_stuff | act | act | ask |
| show_at_end | act | act | queue at Land |
| away | act (sandbox) | act + label assumption | queue |

Every decision emits `tool.scored` with a one-line `rule` ("Asked because it touches src/auth (always ask)"). Show it as a `rule.notice` in the activity stream.

Write table-driven unit tests for the scorer first.

---

## 9. UI spec

### 9.1 Layout: "Calm Control Room"

```
┌───────────────────────────── Top bar: task · mode (time-based) · budget ─────────────────────────────┐
├── Agent rail ──┬──────────────── Code map / Live preview (toggle) ──────────────┬── Needs you ───────┤
│ one row/agent  │ treemap of repo; presence marks; heat trail; fog of war;        │ ranked questions, │
│ state + "now"  │ painted areas; overlap hatching                                  │ recommended answer│
│ review debt    │                                                                  │ one tap           │
├────────────────┴──────────────────────────────────────────────────────────────────┴───────────────────┤
│ Time river: one lane per agent, checkpoint dots, dashed playhead = now, hollow dots = plan ahead      │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Where** in the centre (spatial memory), **when** along the bottom (left-to-right time needs no legend), **who** in the left rail (common region per agent), **what needs me** on the right (the only call to action).
- Activity stream (chapters) opens as a drawer from an agent row, not as a permanent column.

### 9.2 Code map details
- Treemap: folder = region, file = tile, area ∝ lines.
- Reading = outline in agent colour; writing = filled; waiting for approval = the only pulsing tile.
- Heat trail: opacity decays over ~10 minutes.
- **Fog of war:** files no agent has read this session are drawn faded. Claims about faded areas are "guessed" by definition.
- Overlap of two agents' leased files: hatched, warning colour.
- Blast radius: on hover of a proposed change, highlight dependents.

### 9.3 Visual language
- Design tokens as CSS custom properties: neutral surfaces, one accent reserved for "needs you", 5 categorical agent colours, status colours (good / warning / critical). Light and dark themes.
- Type scale: 12 / 13 / 15 / 20. One family (system UI is fine for v0).
- Spacing in steps of 4/8. Radius 8.
- Motion: 150–200 ms ease-out for state changes; the "waiting" pulse is slow (≈2 s) and stops on hover. Respect `prefers-reduced-motion`.
- Accessibility: WCAG 2.2 AA contrast, full keyboard flow (rail ↑↓, inbox 1/2/3 to answer, `u` to undo last step, `[` `]` to scrub the time river), states announced via ARIA live region (polite).

---

## 10. Phases (build in order; each ends in a clickable demo)

**Phase 1 — Walking skeleton (build now)**
- Monorepo, core types, event log, SSE stream, MockAgent with 2 recorded scripts.
- Create a session + task on the demo repo; MockAgent runs in a worktree.
- Agent rail with six states and the "now" sentence; activity drawer with chapters.
- *Accept when:* I can start a mock run, watch states change live, open the drawer, reload the page and see the same state rebuilt from the log.

**Phase 2 — Undo**
- Checkpoint on every `file.written` (hidden refs). Time river with scrub (map shows state at that checkpoint). Revert by step and by file. Land with confirm.
- *Accept when:* I revert step 3 of 5 and the app shows which later steps depend on it before applying.

**Phase 3 — Handshake engine**
- `handshake.yaml`, scorer, hard gates, question inbox with recommended answers, one-line rule notices, confidence chips on hunks.
- Swap MockAgent for the real SDK behind a flag.

**Phase 4 — Seeing**
- Treemap with presence, heat, fog of war, blast radius. Live preview (iframe of the demo app's dev server) with changed elements outlined.

**Phase 5 — Parallel**
- Several agents, file leases + overlap hatching, review debt backpressure, return briefing ("while you were away": done / waiting / risky / unverified).

**Phase 6 — Autonomy**
- Time-based modes in the top bar, autonomy paint on the map, default-on-timeout, trust ledger proposals ("18 of 20 changes here accepted unedited — raise autonomy?"; never auto-raise).

Later bets (do not build yet; keep the event schema ready for them): point-to-prompt on the live preview, ghost run (predicted diff shape before acting), comprehension debt + "walk me through it", ambient mini-window, voice steering, weekly handshake retro, replay → PR description.

---

## 11. `/lab` — rough variants (build with Phase 1)

I want to compare directions before polishing. Build three **rough, greyscale-ish** variants of the main screen at `/lab/a`, `/lab/b`, `/lab/c`, all fed by the same MockAgent stream:

- **A. Control Room** — grid of agent cards, one per agent.
- **B. Living Canvas** — the code map fills the screen; agents are presence marks; inbox as a floating panel.
- **C. The Score** — horizontal lanes per agent like a DAW; playhead = now; map as a small inset.

Plus `/lab/hybrid` = the Calm Control Room in §9.1. Under each, a 3-line note: what it optimises for, what it costs the user (attention, learning, scanning), and your recommendation. Rough is fine; this is for judgement, not polish.

---

## 12. Demo repo and mock data

- Create `demo/sample-app`: a tiny Vue app (5–8 components, a form with validation, a fake auth module, docs folder, a few tests). This is the only repo agents touch during development.
- MockAgent scripts in `apps/server/mock-scripts/*.jsonl`: realistic event sequences for (1) "add email validation to forms" — reads, writes, a test failure, a question, completion; (2) "refactor date utils" — wide change, plan first, overlap with script 1 on one file.
- No real names, emails or secrets anywhere. Use obvious placeholders.

---

## 13. Non-goals for v0

- No user accounts, no cloud hosting, no multi-user.
- No support for non-Claude agents (keep the runtime interface clean enough to add later).
- No editor: we show diffs and code, we do not compete with an IDE.
- No mobile layout beyond "doesn't break".

---

## 14. Safety rules for the app itself

- Agents never get network access by default; package installs are a hard gate.
- Agents never see secrets: `.env*` is excluded from context and from the map.
- Nothing is written outside the task's worktree. The server enforces this, not the prompt.
- Land, push and any git operation on my real branches require an explicit click + confirm.
- If an operation cannot be undone, the UI says so **before** it runs.

---

## 15. Definition of done for each hand-back

1. `pnpm i && pnpm dev` starts everything; `pnpm test` is green.
2. README: how to run, how to record a new mock script, architecture in 10 lines.
3. `docs/DECISIONS.md`: one entry per decision (context, choice, why, how to reverse).
4. `docs/JOURNAL.md`: the portfolio case-study log. Per phase: what we tried, what the /lab variants taught us, one or two screenshots (mock data only), and the design principle it confirmed or broke. Write it for a reader who is a designer, not a developer.
5. A short numbered test checklist for me to click through.
6. A "Not asked for" list.
7. Known gaps, each tagged with confidence (verified / inferred / guessed).
8. If this conversation got long, a ready-to-paste handoff prompt for a fresh session (goal, decisions made, open questions, next step).

**First reply:** the plan for Phase 1 + /lab, your 3 decisions with recommendations, and what you'd change in this brief. Then wait.
