# Todoist personal priority

This Tampermonkey userscript ranks visible Todoist tasks using labels and time left. Each list or board column is ranked separately. Unscored tasks stay in their slots. The script changes the display in your browser only and makes no API calls.

## Install

1. [Build the userscript locally](#build-from-source). Leave the ZIP intact.
2. Open **Tampermonkey → Dashboard → Utilities → Import from file** and choose `dist/todoist-priority.zip`.
3. Confirm the import, enable one copy of **Todoist · Personal priority** and reload Todoist.

You can also paste the contents of `dist/todoist-priority.user.js` into Tampermonkey’s editor. Node.js is only needed for the build.

## How to use

Create a task in Todoist and add labels in Quick Add. Try `%i5` for importance,
`%d4` for difficulty, `%e7m` for mental energy, `%e2p` for physical energy,
`%t3h` for estimated time and `%s6` for the number of steps. Rate importance,
difficulty and energy from 0 to 10. For minutes use `%t30m`. Ranges such as
`%d5-7`, `%e4-6m`, `%s4-8` and `%t1-2h` use the midpoint. Omit unknown values.

The script ranks tasks in each visible group by importance, effort and urgency.
Set a due date with a time or use `%by_2027-01-30_1430` for January 30, 2027 at
14:30 local time. Priority increases as the finish time approaches. Rankings
refresh when tasks change and every minute. Tasks without a valid scoring label
stay in place. Only browsers running the script show the new order.

## Ranking details

Energy labels start with `e` and end with `m` for mental or `p` for physical. Replace old labels like `%m7` and `%p2` with `%e7m` and `%e2p`. Conflicting values affect only that type of energy.

Importance sets the base score. Effort slightly favors easier tasks. A recognized finish time adds urgency, with a larger bonus for difficult tasks with many steps. Date-only values add no urgency. Missing ratings and step counts default to 5 and missing duration defaults to one hour. At least one valid rating, duration or step count is required for a score.

The script can rank only the cards Todoist has rendered. Mixed nesting levels and unsupported layouts are skipped. Keyboard navigation may follow Todoist’s original order. For diagnostics, filter the browser console by `Todoist priority` and expand a refresh.

## Build from source

Use Node.js 22 or newer and npm. From the repository root, run

```sh
npm ci
npm run build
```

The JavaScript build combines the source files and the two-paragraph guide. It creates both `dist/todoist-priority.user.js` and `dist/todoist-priority.zip`. Only the userscript and its Tampermonkey options go into the ZIP. Git ignores the generated `dist/` directory. Run `npm test` to rebuild and run the tests.

## Source files

`src/main.js` connects the five classes. The shared contracts are documented with JSDoc in `src/interfaces.js`.

| File              | Responsibility                              |
| ----------------- | ------------------------------------------- |
| RefreshSource.js  | Observe page changes and schedule refreshes |
| TodoistBoard.js   | Read task groups and apply CSS order        |
| LabelReader.js    | Interpret labels and ranges                 |
| PriorityPolicy.js | Calculate the score and urgency bonus       |
| TaskRanker.js     | Order scored cards within each group        |
