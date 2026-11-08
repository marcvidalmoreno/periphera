# Journal: building Periphera

A case-study log, written for designers. Each phase covers what we tried, what we learned, and which design principle it confirmed or bent. Screenshots use mock data only.

---

## Phase 1: walking skeleton and /lab (2026-11-08)

### What we set out to prove

One claim carries the whole product: **if every fact is an event in one log, every screen is just a way of looking at that log.** If that holds, then "undo", "replay", "where were we" and "reload the page" all become the same operation: read the log again.

So Phase 1 builds the plumbing and the smallest useful surface on top of it:
- a rail with one row per agent (who is doing what),
- a drawer with that agent's story in chapters,
- a glance summary.

Then it adds four rough layouts (`/lab`) to choose a direction before polishing anything.

### What it looks like

![Two agents, both waiting on a decision](journal/phase1-main-waiting.png)

*Two agents work in parallel. Both are asking a question, so both rows have grown to hold it, with the recommended answer as the one coloured button. The glance strip answers "is anything wrong?" in six numbers; the eye skips the faint zeros.*

![The activity drawer](journal/phase1-drawer.png)

*An agent's story as chapters: about 40 raw events become 9 lines. "Left the plan" stands out by its stripe, and so does the open question.*

### The /lab variants: what they taught us

All four views are fed by the **same live run**, so the comparison is fair.

| Variant | What it got right | What it cost |
| --- | --- | --- |
| [A · Control Room](journal/lab-a.png) | One card per agent is a complete status. Great for "how many are busy?" | Every card is a focal point. With two agents it's fine; with five, attention splits five ways. And it never says *where* the change happened. |
| [B · Living Canvas](journal/lab-b.png) | The map is immediately readable. You *see* that both agents touched the signup form (the hatched tile) before any conflict exists. Unread files fade ("fog of war"). | The agents shrink to small marks, easy to miss. Time is invisible. The floating inbox covers part of the map it serves. |
| [C · The Score](journal/lab-c.png) | Time read left to right needs no legend. Plan steps still ahead (hollow dots) make "how much is left" a shape, not a number. | A new metaphor to learn, and "where" shrinks to an inset you can't read. |
| [Hybrid · Calm Control Room](journal/lab-hybrid.png) | Each region answers one question: who (left), where (centre), when (bottom), what needs me (right). | Four regions to learn on day one. It needs width. |

**Recommendation (mine, to be confirmed by Marc):** the hybrid. Each single direction serves one question very well and hides the others. The hybrid gives each question a permanent place, so you find it by location instead of by reading (common region, spatial memory). Phase 2 (the time river and undo) and Phase 4 (the map) should be built straight into this layout.

### Principles: confirmed, bent, open

- **Confirmed: "one log, many views."** Five screens (the main view and four lab variants) render the same stream, and a page reload rebuilds the exact same state. An end-to-end test snapshots every row and every count, reloads, and compares.
- **Confirmed: "calm by default", with a number to prove it.** Chunking an agent's activity into chapters turned about 40 events into 9 to 13 lines. Watching the real scripts showed one wasted line per plan step ("Finished step X" right after the test that finished it), so a ticked step now attaches to the chapter it closes.
- **Bent: "one moving thing."** The rule says only the *waiting* state animates. With two agents waiting, two rings pulse, plus their two tiles on the map: four moving things for one meaning. **Open question for Phase 3:** should only the top-ranked question pulse, with the others shown still but in the accent colour? (Ranking by cost-if-wrong already exists.)
- **Confirmed: "honest by default" (the handshake's error rule).** A server restart mid-run left a question "open" that no one could answer any more, so the screen asked for attention it could never release. The fix is a new event, *question withdrawn*. Calling it *defaulted* would have been a quiet lie in the log.
- **Small lesson: what a finished row should say.** After a run, the rail said "Running the tests again" next to "Done". The "now" sentence now becomes the outcome ("Email validation in 2 forms, 11 tests passing"). A glance at a finished row should say what was achieved, not the last thing that happened.
- **Small lesson: no fake numbers.** The brief puts a budget meter in the top bar. A mock run costs nothing, and a made-up figure would teach the wrong level of trust, so the meter waits for the real SDK (Phase 3).

### What's next

Phase 2 (undo): a checkpoint for every write, the time river with scrubbing, revert by step and by file, and Land as the only door out. It goes into the hybrid layout.

---

## Phase 2: undo (2026-11-08)

### What we set out to prove

Delegating to an agent feels safe only if taking its work back is cheap. Phase 2 tests one promise: **every change can be undone in one move, and the app tells you what else would go with it before it goes.**

The acceptance test from the brief: revert step 3 of a run, and see which later steps depend on it *before* anything is applied.

### What it looks like

![The main screen in the hybrid layout, after a run](journal/phase2-main.png)

*The hybrid layout from /lab, now the main screen. Who on the left, where in the centre, what changed on the right, when along the bottom. Each dot on the river is one step: one write by the agent, with a checkpoint before it.*

![Scrubbed back to step 3, with the revert preview open](journal/phase2-revert-preview.png)

*Scrubbed back to step 3. The centre shows the code as it was, inside a tinted frame. The right panel lists what would go: step 3, plus steps 4 and 5, which use the name step 3 adds. The river rings the same two dots, so you also see when they happened. Nothing has changed yet.*

![After the revert](journal/phase2-reverted.png)

*After "Revert all 3": the three dots are struck through, a ↶ mark records the revert, and one quiet line offers Restore.*

![Land, the only way out](journal/phase2-land.png)

*Land is the only modal in the app. It lists what leaves the sandbox and says, before the click, which choice can't be undone.*

### What we tried, and what it taught us

- **What is a "step"?** Marc chose one agent write over one plan step. A plan step like "use it in the signup and login forms" can hold five writes in two files, so undoing it would throw away good work along with the bad. Plan steps still show, as faint bands behind the dots: the river shows both levels at once.
- **Text alone lies about dependencies.** As plain text, reverting step 3 merges cleanly: no conflict, no warning. The result is a form that uses a name that no longer exists. So the app reads names too ("step 4 uses `emailMessage`"), and it labels that reason *inferred*, because it comes from reading code, not from a fact. A change to the same lines is labelled *verified*. Principle 6 ("confidence is visible") ended up in the undo dialog, not only in diff hunks.
- **The past must not hide the present.** The first idea was to take the whole screen back in time while scrubbing. But then a question waiting on you would vanish from the rail. Only the centre goes back now, inside a tinted frame with a banner: inside the frame is *then*, outside is *now*. That's common region doing the work of a legend.
- **The map must not move.** In the first build, the banner was shorter than the header it replaced, so the map re-laid itself out when you started scrubbing: same files, different places. Spatial memory is the reason the map exists, so the header now keeps one height.
- **Time as order, not duration.** On a clock scale, a burst of writes in a fraction of a second becomes one blob you can't click, and a two-minute wait for you squeezes everything else into a corner. The river spaces events evenly: it shows the order of what happened, which is what you need when you scrub.
- **Undo is itself undoable.** A revert is just another checkpoint, so Restore needs no special case: it reverts the revert. That made `u` safe to act on at once, with no dialog.

### Principles: confirmed, bent, open

- **Confirmed: "undo before action".** Every write has a checkpoint before it, on a hidden ref that no branch list shows. Tests check that the agent's worktree and every branch are left untouched.
- **Confirmed: "one log, many views", now with time travel.** Scrubbing doesn't have its own data. It is the same projection, folded only up to that checkpoint.
- **Confirmed: interruptions are priced, for the human too.** The handshake's error-cost rule decided the shape of each control:
  - `u` takes back the last step: nothing later depends on it, and it can be restored. Low cost, so act and say so.
  - Reverting a step that others depend on: medium cost, so show a preview first.
  - Land leaves the sandbox: high cost. It gets a modal and a plain sentence about what can't be undone.
- **Confirmed: "say it before it runs".** The Land dialog marks a new branch as reversible, and an existing branch as something Periphera can't take back.
- **Bent: honest liveness.** Reverts wait until the task's agent stops. An agent that keeps writing on top of a revert it doesn't know about would quietly undo it. That honesty costs some immediacy. Phase 3 can tell the agent about the revert and lift the wait.
- **Open:** the map still paints a file as "written" after its steps are taken back. It shows history, not the current state. Phase 4 (the map) should decide whether reverted work fades.

### What's next

Phase 3 (the handshake engine): `handshake.yaml`, the cost scorer, hard gates, the question inbox in the right column (where questions finally leave the rail rows), rule notices, confidence chips on hunks, and the real Agent SDK behind a flag. The open question from Phase 1 stays on its list: with two agents waiting, should only the top-ranked question pulse?
