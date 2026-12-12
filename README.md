# Todoist personal priority

This Tampermonkey userscript ranks visible Todoist tasks using labels and time left. Each list or board column is ranked separately. Every open card receives a score range, including cards without labels. The script changes the display in your browser only and makes no API calls.

## Install

1. [Build the userscript locally](#build-from-source). Leave the ZIP intact.
2. Open **Tampermonkey → Dashboard → Utilities → Import from file** and choose `dist/todoist-priority.zip`.
3. Confirm the import, enable one copy of **Todoist · Personal priority** and reload Todoist.

You can also paste the contents of `dist/todoist-priority.user.js` into Tampermonkey’s editor. Node.js is only needed for the build.

## How to use

Create a task in Todoist and add labels in Quick Add. Try `%i5` for importance,
`%d4` for difficulty, `%e7m` for mental energy, `%e2p` for physical energy,
`%t3h` for estimated time and `%s6` for the number of steps. Rate importance,
difficulty and energy from 0 to 10. For minutes use `%t30m`. Use ranges like
`%d5-7`, `%e4-6m`, `%s4-8` or `%t1-2h`. Update the remaining hours after each session.

Set a timed due date or use `%by_2027-01-30_1430` for January 30, 2027 at
14:30 local time. Overdue tasks come first, oldest missed deadline first.
For `%t2-5h`, urgency rises linearly during the last two hours, then doubles
every 24 hours overdue. The script checks edited cards for changes to scoring
labels, deadlines, completion or layout. Scrolling alone does not trigger a
refresh. When Todoist replaces rows during scrolling, the script waits for
180 ms of quiet before ranking the new rows. With upcoming deadlines it also
refreshes each minute and at the next cutoff.

## Ranking details

Energy labels start with `e` and end with `m` for mental or `p` for physical. Replace old labels like `%m7` and `%p2` with `%e7m` and `%e2p`. Conflicting values affect only that type of energy.

An explicit ISO date-only deadline expires at the next local midnight. Ordinary date-only scheduling adds no urgency.

Importance contributes up to one point. A single step count allows two steps either way with a minimum of one. Explicit ranges stay intact. The policy sums the lower and upper bounds separately. The ranker derives a midpoint only for comparison. Missing ratings and steps default to five, duration to four hours. A card without labels or a deadline gets a range of [3, 3].

Difficulty, steps and duration contribute independently to every task. Duration penalties stop at eight hours. Adding a deadline shifts both score bounds by the same amount.

Deadline pressure starts at zero, reaches 20 points at the cutoff and doubles up to 32 times. The exact missed time always takes precedence. See `src/PriorityPolicy.txt` for the formulas.

The script can rank only the cards Todoist has rendered. Mixed nesting levels and unsupported layouts are skipped. Keyboard navigation may follow Todoist’s original order. For diagnostics, filter the browser console by `Todoist priority` and expand a refresh.

## Build from source

Use Node.js 22.13 or a current LTS release and npm. From the repository root, run

```sh
npm ci
npm run build
```

The JavaScript build combines the source files and the two-paragraph guide. It creates both `dist/todoist-priority.user.js` and `dist/todoist-priority.zip`. Only the userscript and its Tampermonkey options go into the ZIP. Git ignores the generated `dist/` directory. Run `npm test` to rebuild and run the tests.

## Source files

`src/main.js` connects the board and scheduler through a callback. The board
notifies the scheduler when ranking inputs change. The scheduler decides
when to run the update. Neither module imports the other.

| File under `src/` | Responsibility |
| --- | --- |
| refresh/RefreshSource.js | Combine notifications, handle scrolling and run timers |
| TodoistBoard/TodoistBoard.js | Group visible rows and check their layout |
| TodoistBoard/TaskReader.js | Read labels, deadlines and completion from a card |
| TodoistBoard/BoardChanges.js | Observe the DOM and compare changed inputs |
| TodoistBoard/BoardDisplay.js | Track row positions and apply CSS order |
| LabelReader.js | Interpret label values and ranges |
| PriorityPolicy.js | Sum component ranges and track the next cutoff |
| TaskRanker.js | Compare missed deadlines and range midpoints |

Shared contracts are documented in `src/interfaces.js`.
