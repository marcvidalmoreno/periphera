# Periphera

A calm supervision surface for coding agents: you see what each agent is doing, you answer the few questions that need a human, and every fact comes from one append-only event log. A portfolio piece and a research playground for human–AI symbiosis. The why is in [docs/CONCEPT.md](docs/CONCEPT.md) and the contract is in [docs/BRIEF.md](docs/BRIEF.md).

![A run waiting for the human: one question, a recommended answer](docs/screenshot.png)

**Live:** none yet. It needs a Node server (SQLite, git worktrees, live stream), so it runs locally; agents are a mock.

**Status:** Phase 2 (undo) on top of Phase 1 (walking skeleton) and the `/lab` variants. Runs use a **MockAgent** only, so no tokens are spent.

## Run it

You need Node 22.13 or newer (for the built-in `node:sqlite`), git 2.38 or newer (Land uses `git merge-tree --write-tree`) and pnpm (`npm i -g pnpm`).

```bash
pnpm i
pnpm dev
```

Then open <http://localhost:5173>. The server runs on port 4317 and Vite on 5173 (Vite proxies `/api`).

- **Main screen** `/` (the hybrid layout chosen in `/lab`): start a run, watch the rail, answer questions (keys `1`/`2`), open an agent's activity.
- **Undo:** every agent write leaves a checkpoint. Scrub the time river with `[` and `]` (or click a dot; `Esc` for now), revert a step or a whole file (the app lists the later steps that depend on it first), or press `u` to undo the last step. **Land…** is the only way out of the sandbox, into a branch you pick.
- **Lab** `/lab/a`, `/lab/b`, `/lab/c`, `/lab/hybrid`: four rough layouts fed by the same stream.

```bash
pnpm test        # unit tests (Vitest) + end-to-end flows (Playwright)
pnpm typecheck   # core, server, web
```

The first time you run the end-to-end tests, Playwright needs its browser: `npx playwright install chromium`.

**Runtime data** lives in `.periphera/` (the event log `periphera.db`, plus throwaway demo repos and worktrees). It is gitignored. To start from an empty log, stop `pnpm dev` and run `pnpm reset:data`.

## The static demo

The live link is the same web app built with `pnpm --filter @periphera/web build:demo` (`VITE_STATIC_DEMO=1`). `apps/web/src/demo.ts` answers the app's API calls from `apps/web/public/demo/recording.json`, a real run recorded by `node scripts/record-demo.mjs` against a local server, and releases the recorded events as you act, so the UI is still the same `reduce()` fold over the log. Only the recorded answer, the step 3 revert and the first landing are available; the rest says so in a calm message.

## Architecture in 10 lines

1. **One event log** (SQLite, append-only; triggers reject UPDATE/DELETE) is the single source of truth.
2. `packages/core` holds the event schema (zod), the domain types and **one pure `reduce()`** that folds events into screen state.
3. The **server** (Hono) appends events and streams them over **SSE**, replaying from `Last-Event-ID`.
4. The **browser** folds the same stream with the same `reduce()`. A reload replays the log, so the state rebuilds exactly.
5. User commands (start, answer, review) are **appended as events** before anything reacts to them.
6. The **orchestrator** turns a command into a session, tasks and runs: one **detached git worktree per task**, inside a throwaway copy of `demo/sample-app`. Every agent write is snapshotted as a **checkpoint** on a hidden ref (`refs/handshake/<task>/<n>`), never on a branch.
7. Runtimes implement one interface (`AgentRuntime`) and only see a host: `emit`, `ask`, `spawnAgent`, `fs`.
8. **SandboxFs** is the only way to write. It refuses paths outside the worktree, links that lead out, `.git` internals and `.env*` files. **Revert** is a 3-way merge per file (all or nothing) and becomes a checkpoint too; **Land** is one commit on a branch you pick.
9. The **MockAgent** replays recorded scripts (`apps/server/mock-scripts/*.jsonl`) through that same host, so files really change and questions really wait.
10. Phase 3 adds a Claude Agent SDK runtime behind the same interface, gated by the handshake engine in a `PreToolUse` hook.

## Read the code in this order

The git history is written as a tutorial: `git log --reverse` reads top to bottom, one concept per commit, and each message says what to read first.

1. [packages/core/src/events.ts](packages/core/src/events.ts) and [reduce.ts](packages/core/src/reduce.ts): the log and its projection
2. [apps/server/src/event-log.ts](apps/server/src/event-log.ts) and [app.ts](apps/server/src/app.ts): storage and the SSE stream
3. [apps/server/src/orchestrator.ts](apps/server/src/orchestrator.ts): commands become runs
4. [apps/web/src/stores/log.ts](apps/web/src/stores/log.ts): the browser's copy of the log
5. [apps/web/src/components/AgentRow.vue](apps/web/src/components/AgentRow.vue): the "who" region

Phase 2 (undo) continues the story:

6. [apps/server/src/checkpoints.ts](apps/server/src/checkpoints.ts) and [history.ts](apps/server/src/history.ts): snapshots on hidden refs
7. [packages/core/src/dependencies.ts](packages/core/src/dependencies.ts): which later steps depend on a step
8. [apps/server/src/undo.ts](apps/server/src/undo.ts) and [land.ts](apps/server/src/land.ts): revert, restore and land
9. [apps/web/src/components/TimeRiver.vue](apps/web/src/components/TimeRiver.vue) and [RevertPreview.vue](apps/web/src/components/RevertPreview.vue): the "when" region and the revert preview

## Record a new mock script

A script records what an agent **does**, not raw events. It is one JSON object per line, and lines starting with `#` are comments. The full format is documented in [packages/core/src/mock-script.ts](packages/core/src/mock-script.ts).

```jsonl
# my-task.jsonl
{"script":"my-task","title":"Rename the auth helpers"}
{"do":"spawn","agent":"a1","name":"Renamer","model":"claude-sonnet-5-5","color":"agent-3"}
{"after":800,"do":"read","agent":"a1","path":"src/auth/session.ts"}
{"after":600,"do":"plan","agent":"a1","steps":["Rename","Update callers"]}
{"after":400,"do":"state","agent":"a1","to":"working"}
{"after":1500,"do":"write","agent":"a1","path":"src/auth/session.ts","replace":{"find":"export function login","with":"export function signIn"},"intent":"Rename login to signIn","confidence":"verified"}
{"do":"tick","agent":"a1","step":1}
{"after":900,"do":"ask","agent":"a1","id":"q1","text":"Keep login as an alias?","options":["Yes","No"],"recommended":"Yes","cost":"low","timeoutSec":120}
{"do":"write","agent":"a1","if":{"q":"q1","is":"Yes"},"path":"src/auth/session.ts","append":"\nexport const login = signIn;\n"}
{"after":700,"do":"finish","agent":"a1","reason":"Renamed login to signIn"}
```

- `after` is the delay in ms since the previous step. Relative delays let you insert a line without renumbering the rest.
- `write` takes `content` (whole file), `replace` (`find` must match the demo app exactly) or `append`.
- `if` plays a step only when an earlier question got that answer, so your answer really matters.
- Put the file in `apps/server/mock-scripts/`, then add a scenario to `SCENARIOS` in [apps/server/src/orchestrator.ts](apps/server/src/orchestrator.ts).
- Run `pnpm test:unit`: [mock-scripts.test.ts](apps/server/src/mock-scripts.test.ts) plays the bundled scripts against the real demo app for every answer, and catches a `replace` whose anchor no longer matches. Add your script to it.

## Docs

- [docs/DECISIONS.md](docs/DECISIONS.md): one entry per decision (context, choice, why, how to reverse)
- [docs/JOURNAL.md](docs/JOURNAL.md): the case-study log, written for designers
