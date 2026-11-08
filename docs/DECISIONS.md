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
- **Update (Phase 2):** the Phase 2 brief asked for the main screen to move to the hybrid, so it did. I read that as Marc's confirmation.

---

## Phase 2: Undo (2026-11-08)

### D19. A "step" is one agent write
- **Context:** revert, `[` `]` and `u` all need one unit. Marc chose it (2026-11-08) from two options: one write, or one plan step.
- **Choice:** a step is one `write` checkpoint: one agent write to one file, labelled with its intent ("Block submit while the email is invalid"). Plan steps show as faint bands behind the dots.
- **Why:** it matches the Ctrl+Z mental model and keeps the dependency list precise. A plan step can hold 5 writes across 2 files, so undoing one would throw away good work.
- **Reverse:** group checkpoints by `stepId` (already in every write checkpoint) and revert the group.

### D20. Checkpoint n is the state after change n, on a hidden ref
- **Choice:**
  - `refs/handshake/<task>/0` is the baseline. Each write (and each revert) adds `refs/handshake/<task>/<n>`, a commit whose parent is checkpoint n-1.
  - Snapshots go through a temporary index (`GIT_INDEX_FILE`), then `write-tree`, `commit-tree` and `update-ref`.
- **Why:**
  - "The state just before change n" is always ref n-1, which satisfies principle 4.
  - The temporary index leaves HEAD, the worktree's index and every branch untouched (*verified*: tests).
  - Hidden refs are outside `refs/heads` and `refs/tags`, so no branch list shows them, but git keeps their commits.
- **Reverse:** delete the hidden refs (`git for-each-ref --format="delete %(refname)" refs/handshake | git update-ref --stdin`).

### D21. One write path: the host records and checkpoints every write
- **Choice:** `RuntimeHost.writeFile()` writes through SandboxFs, appends `file.written`, then `checkpoint.created`. The mock-script player no longer emits `file.written` itself.
- **Why:** no runtime can write without a checkpoint, the Phase 3 SDK runtime included.
- **Reverse:** move the emit back into the player. Not advised.

### D22. Dependencies come from two text checks, one verified and one inferred
- **Choice:** a later step depends on an earlier one when:
  - it changed lines the earlier step wrote (*verified*: a text fact), or
  - it mentions a name the earlier step introduced (*inferred*). Inside a file every new name counts; across files only exported ones do. Redeclaring a name doesn't count.
- **Why:**
  - Text alone misses the important case. In the email script, reverting step 3 on its own merges cleanly and leaves `emailMessage` used but undefined. Only the name check catches it (*verified*: test on the real script).
  - The UI shows the confidence tag on each reason.
- **Known limits (*inferred*):** names are found with regular expressions, not a parser. Shadowed names, dynamic access and CSS or template-only links are missed, and a common short name can give a false positive.
- **Reverse:** replace `declarations()` in [dependencies.ts](../packages/core/src/dependencies.ts) with the TypeScript compiler API or tree-sitter. Same output shape.

### D23. A revert is a 3-way merge, all or nothing, and itself a checkpoint
- **Choice:**
  - Each change is taken back with `git merge-file current after before`, newest first, all in memory.
  - One conflict refuses the whole revert (`revert.refused`), and nothing is written.
  - A successful revert writes through SandboxFs and becomes a `revert` checkpoint. Restore = revert that checkpoint.
- **Why:**
  - It never leaves a half-reverted worktree.
  - Later edits elsewhere in the same file survive.
  - "Undo the undo" needs no special case.
- **Reverse:** swap `takeBack()` in [undo.ts](../apps/server/src/undo.ts) for another merge (for example, a pure TypeScript diff3, which a browser-only demo would need; D13).

### D24. Reverts and Land wait while the task's agent is running
- **Choice:** the server answers 409 and logs nothing; the UI disables the buttons and says why. `u` skips running tasks.
- **Why:** an agent writing on top of a revert it doesn't know about would break its next `replace`, or quietly undo the revert.
- **Reverse:** Phase 3 can tell a live agent about the revert (a message, or a `PreToolUse` refusal), then allow it.

### D25. Bad input is refused before the log; refusals of real requests are events
- **Choice:** unknown ids, invalid sets, bad branch names and running tasks get an HTTP error and no event. Once `revert.requested` or `land.requested` is in the log, the outcome is always `.applied` or `.refused`.
- **Why:** the log never shows a request without its outcome, and it isn't filled with typos.

### D26. Land is one commit, a new branch by default
- **Choice:**
  - Land takes the net change (baseline → newest checkpoint) as one commit.
  - **New branch** (suggested `periphera/<task>`) is the default: reversible by deleting the branch.
  - **Existing branch:** a 3-way merge on git objects (`git merge-tree --write-tree`, git ≥ 2.38; *verified*: git 2.55 here). Conflicts are refused with the file names.
  - The branch moves with `update-ref` and an old-value check. A checked-out branch's files follow with `read-tree -m -u`.
- **Why:**
  - The safe choice is the default.
  - The dialog can say, before the click, which choice Periphera can't take back.
  - No worktree is disturbed while building the commit.
- **Reverse:** land each checkpoint as its own commit (cherry-pick the chain) if the history should be kept.

### D27. Still no SQLite projection tables
- **Context:** D6 left the door open for Phase 2.
- **Choice:** checkpoints, reverts and lands live in the in-memory projection, folded by the same `reduce()`.
- **Why:** queries are per task, over a few dozen rows. File contents come from git (cached per commit), not from the database.
- **Reverse:** add a `checkpoints` table, rebuilt from `checkpoint.created`, if queries grow.

### D28. Scrubbing moves only the centre back in time
- **Choice:**
  - The glance strip and the map show `projectUntil(seq)`, inside a tinted frame with a banner.
  - The rail, the right panel and the river stay live.
  - The header keeps one height, so the map layout never moves between then and now.
- **Why:**
  - A question waiting on you never disappears while you look at the past.
  - Common region makes "inside the frame = then" readable without a legend.
  - A stable map protects spatial memory.
- **Reverse:** pass `log.view*` to the rail too.

### D29. The river draws time as order, not duration
- **Choice:** dots are spaced by event index.
- **Why:** a burst of writes in 50 ms would be one unclickable blob, and a two-minute wait for the human would push everything else into a corner (*inferred* from how a time scale spreads these runs). Order is what scrubbing needs.
- **Reverse:** use `scaleTime` on `ts` in [TimeRiver.vue](../apps/web/src/components/TimeRiver.vue). Maybe as a toggle.

### D30. Throwaway repos set `core.autocrlf=false`
- **Context:** with a global `core.autocrlf=true` (Marc's machine; *verified*), Phase 1 worktrees had mixed CRLF/LF files.
- **Choice:** a local setting in each session repo.
- **Why:** undo compares disk with checkpoints byte for byte. Nothing outside `.periphera/` changes.
- **Reverse:** remove the line in [workspace.ts](../apps/server/src/workspace.ts) (undo would then misfire on Windows).

### D31. `u` acts at once, with Restore; Land is the only modal
- **Choice:**
  - `u` reverts the newest live step without a dialog and says so in one line, with *Restore*.
  - Revert by step or file shows an inline preview.
  - Land opens a modal `<dialog>`.
- **Why:** this is the handshake's error-cost rule applied to the human:
  - The last step has no later dependents, and the undo is undoable: low cost, act and say.
  - A revert with dependents is medium: show it first.
  - Land leaves the sandbox: full attention, and say what can't be undone.
- **Reverse:** route `u` through the preview, as "Revert this step…" does.

### D32. The schema stays at version 1
- **Context:** `checkpoint.created`, `revert.*` and `land.*` changed shape, and `revert.refused` / `land.refused` are new.
- **Why:** Phase 1 sketched these payloads but never emitted them (*inferred*: no emitter in the Phase 1 code), so no stored log holds the old shape. Phase 1 logs replay unchanged.
- **Reverse:** bump `SCHEMA_VERSION` if a stored log ever has to be migrated.
