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
