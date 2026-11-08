# Decisions

One entry per decision: context, choice, why, and how to reverse it. Newest phase last. Confidence tags: *verified* (checked), *inferred* (reasoned from evidence), *guessed*.

---

## Phase 1 (2026-11-08)

### D1. A pnpm monorepo that imports packages from source
- **Context:** the server and the browser must agree on the event schema and on what each event means.
- **Choice:** pnpm workspaces with `packages/core`, `apps/server` and `apps/web`. Core is imported as TypeScript source (`"exports": "./src/index.ts"`), with no build step.
- **Why:** one `reduce()` and one schema, shared by both sides, can't drift apart. There's no build step to forget.
- **Reverse:** add a `tsc` build to core and point `exports` at `dist/`.

### D2. Hono for the server
- **Choice:** Hono on `@hono/node-server`, not Fastify.
- **Why:** it's small and TypeScript-first, has a built-in SSE helper (`streamSSE`), and is easy to test with `app.request()` without opening a port.
- **Reverse:** the HTTP surface is one file ([app.ts](../apps/server/src/app.ts)); porting it to Fastify is mechanical.

### D3. Node's built-in `node:sqlite` instead of better-sqlite3
- **Context:** Marc approved it (2026-11-08). `node:sqlite` loads without a warning on Node 24.21 (*verified*: ran it).
- **Why:** there's no native module to compile on Windows.
- **Reverse:** swap `DatabaseSync` for better-sqlite3 in [db.ts](../apps/server/src/db.ts). The API is almost the same (`prepare`, `get`, `all`, `exec`).

### D4. Append-only enforced by the database
- **Choice:** two SQLite triggers abort any `UPDATE` or `DELETE` on `events`.
- **Why:** principle 7 makes the log the truth. A convention can be broken by a future bug; a trigger can't.
- **Reverse:** drop the triggers. That's not advised: corrections should be new events.

### D5. Additions to the event envelope and schema
- **Choice:** the envelope gains `seq` (the log's own counter) and `v` (schema version). New event types: `run.started`, `run.finished`, `test.ran` and `question.withdrawn`.
- **Why:**
  - `seq` gives a total order without gaps, which SSE resume needs (`Last-Event-ID` = seq). Clocks can tie or jump.
  - `question.withdrawn` exists because an interrupted run's question must stop asking for attention, and the log must not claim a default was taken.
- **Reverse:** these are additive; removing them means migrating stored events.

### D6. Projections in memory, rebuilt from the log
- **Context:** the brief allows SQLite projection tables.
- **Choice:** in Phase 1 the server keeps its projection in memory (`LiveProjection`), folded at boot with the same `reduce()` the browser uses. There are no projection tables.
- **Why:** it's the simplest thing that proves "rebuild from the log", and at demo scale replay takes milliseconds.
- **Reverse:** Phase 2 adds tables (for example, checkpoints) when queries need them. They stay disposable and rebuildable from events.

### D7. Demo repo: a tracked template, copied into throwaway repos
- **Context:** Marc approved it (2026-11-08) and mentioned a future Vercel deployment.
- **Choice:** `demo/sample-app` is tracked. Each session copies it to `.periphera/repos/<session>`, runs `git init` with one baseline commit, and creates one **detached** worktree per task under `.periphera/worktrees/<task>`.
- **Why:**
  - Agents never touch the Periphera repo or your branches.
  - `--detach` creates no branches.
  - Demo commits use a placeholder identity (`demo@periphera.invalid`).
  - Paths in events are stored relative to the project, so the log holds no user folder names.
- **Reverse:** point `Workspace` at another template or an existing repo. It's one constructor argument.

### D8. SandboxFs compares canonical paths
- **Context:** on Windows, Node's JS `realpathSync` keeps 8.3 short names (`C:\Users\ABC~1\…`), while `fs.promises.realpath` expands them. Comparing the two made every path look "outside" (*verified*: failing test).
- **Choice:** use `realpathSync.native` everywhere. A path that doesn't exist yet is canonicalised by resolving its nearest existing parent.
- **Reverse:** none needed; this is a correctness fix.

### D9. Mock scripts record behaviour, not events
- **Choice:**
  - JSONL steps (`read`, `write`, `ask`, …) played through the same `RuntimeHost` a real runtime uses.
  - `after` holds relative delays.
  - `speed` multiplies them.
  - `if` makes a step depend on an earlier answer.
- **Why:**
  - The mock exercises the real code paths: files really change, and questions really wait.
  - Relative delays make scripts easy to edit.
  - `if` keeps the demo honest when you pick the non-recommended answer.
- **Reverse:** the player is one function ([mock-script.ts](../packages/core/src/mock-script.ts)).

### D10. Phase 1 answers questions in the rail row
- **Context:** script 1 asks a question in Phase 1, but the full inbox is Phase 3.
- **Choice:** a waiting agent's row grows to show the question, with the recommended answer as the accent button and keys `1`/`2`.
- **Why:** proximity (Gestalt): the decision sits next to the agent that asked, with no cross-referencing.
- **Reverse:** Phase 3's inbox can take over; the row can keep a compact "1 question" link.

### D11. Default on timeout
- **Choice:** the timeout scales with the run's speed. At speed 0 (tests) there is no timer. `question.defaulted` is itself the one-line notice; no second `rule.notice` is added. Questions without a timeout never default (script 2's medium-cost question has none).
- **Reverse:** emit a `rule.notice` too, if the activity stream should repeat it.

### D12. The handshake gate belongs in a `PreToolUse` hook (Phase 3)
- **Evidence (*verified*, current Agent SDK docs, 2026-11-08):**
  - `query()`, `canUseTool` and `hooks.PreToolUse` / `PostToolUse` exist.
  - A `PreToolUse` hook can return `permissionDecision: allow | deny | ask | defer` and `updatedInput`.
  - `canUseTool` is **skipped** for calls approved earlier (allow rules, reads inside the working directory, `acceptEdits`).
  - Hooks time out after 600 s by default.
- **Choice:** score every tool call in `PreToolUse`. Set the hook's `timeout` above the question timeout, or use `defer` for "queue at Land".
- **Open risk (*inferred*, not checked):** hook matchers only see tool names, so Bash can write anywhere, and the OS sandbox is likely unavailable on native Windows. Proposal: the real agent gets no Bash in v0; tests run through one custom `run_tests` tool that the server executes.

### D13. A future Vercel deployment means a browser-only demo
- **Context:** Marc plans to deploy on Vercel (Hobby plan).
- **Choice now:** keep everything a demo needs pure in `packages/core` (schema, reducer, chapters, script player, text changes).
- **Why:** Vercel functions can't keep a writable SQLite file, long-lived SSE connections or git worktrees (*inferred*, from how serverless functions work; check Vercel's current limits before building). A demo build can play scripts in the browser against in-memory files with the same core.
- **Reverse:** host the Node server elsewhere (any VM or container) and keep the full architecture.

### D14. TypeScript 7 for core and server, TypeScript 5.9 for the web app
- **Context:** pnpm resolved TypeScript 7 (the native compiler). `vue-tsc` fails on it, because TS 7 has no JS API (`lib/tsc` isn't exported; *verified*).
- **Choice:** `apps/web` pins `typescript@~5.9` for `vue-tsc`.
- **Reverse:** drop the pin once `vue-tsc` supports TypeScript 7.

### D15. pnpm 12 blocks install scripts; esbuild is allowed explicitly
- **Context:** pnpm 12 treats blocked dependency build scripts as an install error.
- **Choice:** `allowBuilds: { esbuild: true }` in `pnpm-workspace.yaml`.
- **Reverse:** remove the line. tsx and Vite still work through esbuild's optional binary packages, but `pnpm i` exits with an error.

### D16. The stream opens with a comment, and the store batches with a timer
- **Context:** both were found in the browser.
  - Vite's proxy holds back headers until the first body chunk, so an empty log looked like "Connecting…" forever.
  - `requestAnimationFrame` pauses in background tabs, so state froze there.
- **Choice:** the server writes `: connected` first. The client batches events in 30 ms windows with `setTimeout`.
- **Reverse:** not advised.

### D17. The server port variable is `PERIPHERA_PORT`, not `PORT`
- **Why:** launchers that run `pnpm dev` (Claude Code's preview, for example) set `PORT` for the web app, and the API server took it too.
- **Reverse:** rename it back in [index.ts](../apps/server/src/index.ts).

### D18. `/lab` is greyscale-ish, and I recommend the hybrid
- **Choice:**
  - Agent colours become greys in `/lab`; the accent keeps its colour.
  - In The Score and the hybrid, the river's "now" snaps to the latest event.
- **Why:**
  - Judge layout and attention, not palette.
  - A playhead that follows the clock would be a second moving thing.
- **Recommendation:** build Phase 2 and later straight into the hybrid layout. See the notes under each variant, and [JOURNAL.md](JOURNAL.md). This is my judgement (*inferred* from the principles); it awaits Marc's.
