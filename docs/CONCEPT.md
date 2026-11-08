# Periphera: a calm coding-agent webapp

Nov 8, 2026 · Marc Vidal Moreno

> Concept report. `docs/BRIEF.md` is the build contract; this file explains the reasoning. If they disagree, the brief wins. The two diagrams (layout and architecture) live in the online doc; their content is restated as text here.

## The idea

Periphera is a web app for supervising coding agents the way a calm radar works: you see what each agent touches, you set how much it may do alone, and every change can be undone in one move.

The core bet: **the scarce resource is your attention, not compute.** So the interface spends attention only where the cost of an error is high, and keeps everything else in the periphery (calm technology, in Weiser's sense).

It does four jobs, in this order of frequency:

1. **Delegate**: hand over a task with a clear contract of what the agent may do alone.
2. **Glance**: know in under 3 seconds what is running, waiting, changed or risky.
3. **Decide**: answer the few questions that really need you, each with a recommended answer.
4. **Recover**: undo a step, a file, a task or one agent's whole work, without fear.

Chat stays, but as the delegation channel. Responsibility lives in a separate supervision surface: the map, the timeline and the question inbox.

The name comes from peripheral awareness. The thesis is human-AI symbiosis (Licklider, 1960): each side does what it is best at, and the tool makes the partnership intuitive. It is a portfolio piece for exploring how to build agentic and interactive systems that way. The handshake (from the PoliMi Human-Centered AI course) is the spine: every feature below is one of its rules made visible.

## The handshake as product rules

Each handshake rule becomes one visible mechanism, so trust tracks what the agent can really do.

| Handshake rule | What the UI does | Human reason |
| --- | --- | --- |
| Say how sure you are: verified, inferred, guessed, and on what basis | Every claim, diff hunk and test result carries a confidence chip. Guessed hunks get a dotted outline. One filter: show only guessed. | Points attention at weak spots instead of auditing everything. Calibrated trust, not blanket trust. |
| Error cost sets the action: low acts and states the assumption, medium asks one question, high asks first | Every action is scored by reversibility, blast radius and visibility. The score maps to act, ask or stop. The mapping is the autonomy dial. | Interruptions happen only where they pay for themselves. |
| Flag errors at once, with how to undo | An error card arrives with a pre-bound Revert to the last good checkpoint. | When recovery is nearly free, people approve bolder work. |
| When a rule changes the action, say it in one line | A single line in the activity stream: "Asked because it touches auth (high cost)." | Keeps the user's mental model in sync with the system. Predictability builds trust. |
| Clear stop points: alone on mechanical work, plan first for wide changes, always ask before public or irreversible | Hard gates on push, deploy, delete, migrations, secrets, package installs, network. No dial setting removes them. | A floor that never moves lets the rest of the dial move freely. |
| Delegate by cost: cheap helpers read, the strong model designs | A small badge shows which model does each step, plus a budget meter per task. | Cost becomes visible and steerable, not a surprise. |
| Context is the interface | A "What the agent knows" panel: pinned files, rules, memory, as one short page you can edit. | The user can fix the cause of a bad answer, not just the answer. |

The contract itself is a project file (`handshake.yaml`), negotiated at the first session and shown as a readable card. Changes to it are versioned and diffable, like code.

## Three rough directions

Recommended: a hybrid, the **Calm Control Room**, which takes the agent rail from A, the map from B and the timeline from C. Each direction alone over-serves one job.

| Direction | Main surface | Best at | Weak at |
| --- | --- | --- | --- |
| A. Control Room | A grid of agent cards, one per session, with state and the "now" sentence | Parallel work: many agents, one glance | Feels like ops. Many cards compete for attention. Says little about *what* changed. |
| B. Living Canvas | The product itself: a map of the codebase, and the running app with changes outlined on top | Seeing what is modified, by place. Strong for UI work and spatial memory. | Backend and refactor work has less to show. Time and undo are hidden. |
| C. The Score | Horizontal lanes per agent, like a DAW or a music score. A playhead marks now: left is history, right is the plan. | Time, undo, parallel rhythm. Branches read as forks in the lane. | New metaphor to learn. Weak on *where* in the code. |

Why the hybrid works in human terms:

- **Where** goes in the centre (B). Spatial memory is strong and stable: people remember that auth is "top left" long after they forget file names.
- **When** goes along the bottom (C). Time read left to right needs no legend, and scrubbing is a known gesture from video.
- **Who** goes in a narrow left rail (A). One row per agent, grouped by common region, with one of six states. The rail stays quiet unless an agent waits on you.
- **What needs me** is a single inbox on the right, the only place that asks for action.

Only one thing moves on screen: an agent waiting for you. Motion is the strongest pre-attentive cue, so it is reserved for the one state that needs a human.

*Layout sketch (diagram in the online doc):* top bar with task and mode ("Ask on big stuff · 10 min"); left rail with four agents (one highlighted as "Waiting on you"), review debt and never-opened counts; centre code map with a filled "forms · writing" region and fading heat tiles, a dashed "auth · painted: always ask" region, an outlined "tests · reading" region, a faded "docs · fog" region and a warning-dashed "ui · overlap, 2 agents" region; right inbox with two question cards, the first highlighted with "Recommended: mock"; bottom time river with one lane per agent, checkpoint dots, a dashed "now" playhead and hollow dots for the plan ahead. The accent marks the only things that need you: the waiting agent and its question.

## Seeing the system

The user should answer six questions at a glance: what is running, what waits, what changed, what failed, what needs approval, what is unverified. Every visual below serves one of them.

**The code map.** A treemap of the repo: folders are regions, files are tiles, area follows size. Agents appear as presence marks, like Figma cursors, in their own colour.

- Reading = an outline. Writing = a filled tile. Waiting for approval = the one pulsing tile.
- Changes leave a heat trail that fades over minutes. Opacity encodes recency, which the eye reads pre-attentively.
- Overlap between two agents' territories shows as hatching, before any merge conflict exists.

**The live preview.** For UI work, the running app sits behind a toggle on the same canvas. Changed elements get an outline and a small badge. Hover shows the code diff; an onion-skin slider shows before and after. Token changes (colour, spacing) list under the element.

**The "now" sentence.** Each agent shows one present-tense line: "Editing CheckoutForm.vue: adding email validation." One line beats a log for working memory; the log is one click away.

**Six states only.** Planning, Working, Waiting on you, Blocked, Done (unreviewed), Done. Each has a shape, a colour and a word, never colour alone.

**Activity in chapters.** Raw steps collapse into chapters: "Explored auth: 14 files read, 0 changed." Chunking keeps the stream scannable; detail unfolds on demand.

**Plan with drift.** The plan is a checklist with live ticks. When actions leave the plan, a drift marker appears with the one-line reason.

**Blast radius.** Before a wide change, the map highlights every file, route and component that depends on what will change. The user judges scope by its shape, not a list.

**Perceived speed.** Progress shows as plan steps done, not spinners. Diffs stream into a skeleton of the files about to change, so waiting has visible content.

## The autonomy dial

Autonomy is set by how much attention you can give right now, not by an abstract slider. You say "I have 10 minutes" and the system works out what it may do alone.

Autonomy is a design choice separate from model capability (Feng, McDonald and Zhang's five levels: operator, collaborator, consultant, approver, observer). Periphera turns those levels into plain, time-based modes:

| Mode | User's role | Agent acts alone on | Agent asks about | Best when |
| --- | --- | --- | --- | --- |
| Pair with me | Operator | Nothing; proposes each step | Every step | Learning, delicate code |
| Check in | Collaborator | Low-cost steps | Medium and high, one at a time | You are at the desk |
| Ask on big stuff | Consultant | Low and medium | High only, batched | 10 to 30 free minutes |
| Show me at the end | Approver | Everything reversible | Hard gates only; work waits at Land | An hour away |
| Away | Observer | Everything inside the sandbox | Nothing; questions queue with defaults | Overnight, in meetings |

Hard gates (push, deploy, delete, migrations, secrets, network, installs) apply in every mode. That floor is what makes the top modes safe to offer.

**Autonomy paint.** On the code map you can paint areas: `/docs` free, `/auth` always ask, `migrations/` locked. Scope rules become spatial, which is easier to recall than a config list.

**The question inbox.** Questions from all agents land in one queue, ranked by how much work they block and how costly a wrong guess is. Each comes with a recommended answer, so most replies are one tap. If an answer would apply to other agents, the inbox says so and applies it once for all.

**Default on timeout.** For a reversible question, the user can set a timeout. When it passes, the agent takes the recommended answer, labels it as an assumption and moves on.

**Mid-run changes.** Turning the dial mid-task applies at the next step, announced in one line. No restart.

**Trust ledger.** The app tracks, per area, how many changes you accepted unedited. It may *propose* more autonomy ("18 of 20 changes in /components accepted unedited; raise autonomy here?"). It never raises it by itself.

## Undo as infrastructure

Every agent write is a checkpoint, automatically, labelled with the step's intent. Undo is designed before the action, not added after.

**The time river.** The bottom band is a timeline of checkpoints, one lane per agent. Scrub it and the map and live preview show the project at that moment. Same gesture as a video scrubber, so no learning cost.

**Undo at five sizes.** A hunk, a step, a file, a whole task, or "everything agent X did in /auth." Scope-filtered revert matches how people think about mistakes: by place and by actor, not by commit hash.

**Dependency-aware revert.** If later steps build on the one you revert, the app shows the chain first: "3 later steps depend on this. Revert them too?" No silent half-states.

**Branch from here.** From any checkpoint: "try another way from here." The river forks; the two branches compare side by side, previews included.

**Reversibility labels, before the action.**

| Label | Examples | Shape |
| --- | --- | --- |
| Reversible | Local file edits, local tests | Solid circle |
| Recoverable | DB migration with a down step, config change | Half circle |
| Irreversible | Push, deploy, send, remote delete, publish | Square, always gated |

**Quarantined side effects.** Agents work in a git worktree plus a sandbox. Nothing touches your real branch or the outside world until you press **Land**. Land is the only door out, and it is always a human step.

**Honest undo.** If something cannot be undone, the app says so before it happens, and shows the compensation plan instead (for example, "revert commit plus a new deploy").

## Parallel work: many agents, one attention

Agents run in parallel; your attention does not. So parallel work is a scheduling problem, and the interface is an attention router.

The market converged on this in 2025 to 2026: Cursor, Copilot, Antigravity and Claude Code all split an editor surface from a manager surface for parallel agents. Periphera goes one step further by managing the *human* side of the queue.

**Review debt as backpressure.** A meter counts changes that are done but unreviewed. When it passes your limit, new agents queue instead of starting. Agents should not produce faster than a human can judge; this is a WIP limit set by review capacity.

**Territories and leases.** Each agent claims the files it plans to edit. Overlaps show on the map as hatching, early. The user can grant the lease to one agent or let both run in separate worktrees and merge later.

**A lead agent, optional.** For big tasks, a lead splits the work into sub-agents, shown as a small tree. You can talk only to the lead (delegate more) or drill into a sub-agent (delegate less). Same dial, applied to structure.

**Best of N.** Run 2 or 3 approaches to one task, then compare them side by side: diffs, test results, and UI previews. Pick one; the others are discarded or kept as branches.

**The return briefing.** When you come back after being away, you get a 30-second digest first: done, waiting on you, risky, unverified. Then the full view. It works like a handoff note between shifts.

**Interruption budget.** You set a maximum number of interruptions per hour. The inbox batches everything else and delivers it at natural breaks, such as when you finish a review.

**Sessions as resumable cards.** Every session can be named, paused, resumed and archived. Each card keeps a "where we left off" summary, which doubles as the handoff prompt for a fresh context.

## Out-of-the-box ideas

These are the bets that would make Periphera feel new rather than another agent IDE. Each is cheap to prototype on top of the event log.

1. **Fog of war.** Code the agent has not read is drawn faded on the map. Any claim about a faded area is "guessed" by definition. Confidence becomes geography: you see where the agent is blind.
2. **The handshake ceremony.** Onboarding is a five-question negotiation: what may it touch, what must it never do, how sure must it be, how do you want questions, what is your time today. The answers write the first `handshake.yaml`.
3. **Point to prompt.** Click an element in the live preview and say "calmer" or "too dense". Direct manipulation plus language: the target is unambiguous, so the prompt can be one word.
4. **Intent diffs.** Diffs show intent first ("Added email validation to 3 forms"), code second. For UI, a visual diff of screenshots sits next to the code diff.
5. **Ghost run.** Before acting, the agent sketches the predicted diff: which files, roughly how many lines, which UI parts. You approve the shape, then it fills it in.
6. **Comprehension debt.** A second meter beside review debt: changes merged that you never opened. A "walk me through it" button turns them into a 2-minute guided tour. It guards against de-skilling and automation complacency.
7. **Ambient mode.** A tiny always-on-top window or phone widget: one shape per agent, filled by progress, pulsing only when it waits for you. Optional soft sounds per state change. Peripheral awareness without opening the app.
8. **Steer by voice, mid-run.** "Not that, use the existing date util." The note is injected at the next step, and the one-line notice confirms it.
9. **Weekly handshake retro.** A short report of where the agent asked when it did not need to, and where it acted when it should have asked. It proposes threshold changes, which you accept or reject.
10. **Replay as documentation.** A finished session becomes the PR description, a changelog entry and a short replay, generated from the event log.

## MVP and build roadmap

Build it as a local-first web app around one idea: **an append-only event log is the single source of truth.** The map, the timeline, the inbox and undo are all views of that log.

**Proposed stack** (inferred; confirm against current docs):

- Agent runtime: Claude Agent SDK in TypeScript, with its permission callback and hooks as the place where the handshake engine scores and gates each tool call.
- Server: Node and TypeScript, streaming events to the browser over Server-Sent Events.
- Front end: Vue 3, Vite, TypeScript, D3 for the treemap and timeline.
- Storage: SQLite for the event log and checkpoints index. Git worktrees per task; checkpoints as hidden refs, so the real history stays clean.
- A **mock agent** that replays recorded event scripts, so the whole UI can be built and tested without spending tokens, and tests stay deterministic.

Symfony could host the shell, but the SDK lives in TypeScript or Python, so v0 stays in Node to avoid a sidecar.

**Phases**, each ending in a demo you can click:

1. **Walking skeleton.** One agent (mock first, then real) on a local demo repo, in a worktree. Events stream into the log; the rail shows state and the "now" sentence; the activity stream groups steps into chapters.
2. **Undo.** Auto-checkpoint per write, the time river, revert by step and by file, Land as the only way out.
3. **Handshake engine.** `handshake.yaml`, the cost scorer, hard gates, the question inbox with recommended answers, one-line rule notices, confidence chips.
4. **Seeing.** The treemap with presence, heat trail and fog of war; blast radius; live preview with outlined changes.
5. **Parallel.** Several agents, leases and overlap hatching, review debt as backpressure, the return briefing.
6. **Autonomy.** Time-based modes, autonomy paint, default on timeout, trust ledger proposals.

*Architecture sketch (diagram in the online doc):* agent runtime (Claude Agent SDK, or a mock that replays recorded runs) → tool call → handshake engine (scores each tool call; act, ask or stop; rules from `handshake.yaml`) → if allowed → worktree + sandbox (checkpoint on every write; Land is the only way out). All three append events to the event log (append-only, SQLite, one source of truth), which streams to the Vue app's four views: agent rail, code map, time river, question inbox. You glance at the views; your answers, reverts and dial changes are appended as events too, so undo, replay, the return briefing and the weekly retro all read from the same log.

## Risks and open questions

The biggest risk is that a tool about calm becomes a busy dashboard. Each feature has to earn its pixels against the 3-second glance.

| Risk | Mitigation |
| --- | --- |
| Dashboard overload | One moving thing at a time; six states only; everything else collapsed by default |
| Automation complacency: at high autonomy, vigilance drops | Review debt and comprehension debt meters; guessed hunks always outlined |
| False sense of undo | Reversibility labels before actions; Land as the only door out; honest undo |
| Token cost of parallel agents | Mock agent for UI work; budget meter per task; model badge per step |
| Sandbox escape or leaked secrets | Worktree plus sandbox, no network by default, secrets never in the agent's context |
| Scope creep | Phases end in a clickable demo; each phase must pass its checklist before the next |

Decided: a portfolio piece, exploring symbiotic, intuitive ways to build agentic and interactive systems with AI. Onboarding and multi-user stay light.

Still open:

- [ ] Claude only, or open to other agents through a shared protocol (ACP-style adapters exist)?
- [ ] Local-only, or a hosted runner too?

## Sources

- [Levels of Autonomy for AI Agents](https://arxiv.org/abs/2506.12469), Feng, McDonald, Zhang (University of Washington)
- [Editor and Manager Surface Separation in Agent IDEs](https://agentpatterns.ai/agent-design/editor-manager-surface-separation/), agentpatterns.ai
- [Agents Need Supervision Surfaces](https://blakecrosley.com/blog/agents-need-supervision-surfaces), Blake Crosley
- [Coding Interfaces](https://tessl.io/patterns/agentic-development-workflow/coding-interfaces/), Tessl patterns
- [Claude Code desktop redesign, parallel sessions](https://agentmarketcap.ai/blog/2026/04/16/claude-code-desktop-redesign-multi-session-sidebar-agent-ide), agentmarketcap
- [Checkpoints in Kiro](https://kiro.dev/docs/chat/checkpoints/), Kiro docs
- [Checkpoints and Restore pattern](https://aiuxplayground.com/pattern/checkpoints-and-restore), AI UX Playground
- [The new rules of UX for AI agents](https://atippins.substack.com/p/the-new-rules-of-ux-for-ai-agents), adjustable autonomy and undo
- [From journey maps to control maps](https://uxdesign.cc/from-journey-maps-to-control-maps-17aac58b9dd9), the autonomy slider idea
- [Multi-agent UX layers: cmux, ACPX, OMX](https://codex.danielvaughan.com/2026/04/09/cmux-acpx-omx-three-layers-multi-agent-ux/), agent adapters
