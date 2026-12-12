/** @import * as Contracts from '../interfaces.js' */
import { currentTime } from "../currentTime.js";
import { BoardChanges } from "./BoardChanges.js";
import { BoardDisplay } from "./BoardDisplay.js";
import {
  excludedSelector,
  fallbackTaskSelector,
  isCompleted,
  readFinishBy,
  readLabels,
  rowSelector,
  taskSelector,
} from "./TaskReader.js";

/**
 * @implements {Contracts.TodoistView}
 * @implements {Contracts.BoardDisplay}
 */
export class TodoistBoard {
  #changes = new BoardChanges();
  #display = new BoardDisplay();

  // Notify the caller when a change can affect ranking.
  // Return a function that stops observation.
  watchChanges(notify) {
    return this.#changes.watch(notify);
  }

  // Compare a batch of mutations with the last board read.
  // Return true when the visible rows or their ranking inputs changed.
  hasChanges(records) {
    return this.#changes.hasChanges(records);
  }

  // Apply the requested order to the last snapshot.
  // Report whether the order changed or the snapshot became stale.
  applyOrder(original, next) {
    return this.#display.applyOrder(original, next);
  }

  // Read visible tasks and remember their inputs and row positions.
  // Return one group per sortable list or column.
  getGroups(now = currentTime()) {
    this.#changes.reset();
    this.#display.beginRead();

    const groups = [];
    for (const [parent, rows] of this.#groupRows()) {
      const reason = this.#skipReason(parent, rows);
      if (reason) {
        this.#changes.rememberSkipped(rows.values());
        console.info("[Todoist priority] 2/6 Skipped group", {
          cards: rows.size,
          reason,
        });
        continue;
      }
      groups.push(this.#readGroup(parent, rows, now));
    }
    this.#display.endRead();

    const cards = groups.reduce(
      (count, group) => count + group.cards.length,
      0,
    );

    console.info("[Todoist priority] 2/6 Read board", {
      groups: groups.length,
      cards,
    });

    if (!cards)
      console.warn(
        "[Todoist priority] 2/6 No sortable cards. Waiting for changes.",
      );
    return groups;
  }

  #findTasks() {
    const tasks = new Set(document.querySelectorAll(taskSelector));
    for (const child of document.querySelectorAll(fallbackTaskSelector)) {
      if (child.closest(taskSelector)) continue;
      const row = child.closest(rowSelector);
      if (row) tasks.add(row);
    }
    return tasks;
  }

  #getRow(task) {
    // Todoist wraps each draggable task in an indexed row of a virtual list.
    const indexedRow = task.closest(
      '[data-testid="virtuoso-item-list"] > [data-item-index]',
    );
    if (indexedRow && indexedRow.querySelectorAll(taskSelector).length === 1) {
      return indexedRow;
    }
    const selector =
      'li, [role="listitem"], [data-rbd-draggable-id], [data-draggable-id]';
    const wrapper = task.closest(selector);
    if (!wrapper || wrapper === task) return task;
    if (wrapper.querySelectorAll(taskSelector).length > 1) return task;
    return wrapper;
  }

  #groupRows() {
    const groups = new Map();
    const tasks = this.#findTasks();
    console.info("[Todoist priority] 2/6 Task elements matched", tasks.size);
    for (const task of tasks) {
      if (task.closest(excludedSelector)) continue;
      if (task.parentElement?.closest(taskSelector)) continue;
      if (isCompleted(task)) continue;
      const row = this.#getRow(task);
      const parent = row.parentElement;
      if (!parent || parent === document.body) continue;
      const rows = groups.get(parent) ?? new Map();
      rows.set(row, task);
      groups.set(parent, rows);
    }
    return groups;
  }

  #skipReason(parent, rows) {
    const layout = getComputedStyle(parent);
    if (layout.display.includes("flex") && layout.flexDirection !== "column") {
      return `Flex direction is ${layout.flexDirection}`;
    }
    if (
      !["block", "flow-root", "flex", "inline-flex"].includes(layout.display)
    ) {
      return `Unsupported layout ${layout.display}`;
    }
    let level;
    for (const [row, task] of rows) {
      const style = getComputedStyle(row);
      if (["absolute", "fixed"].includes(style.position))
        return `Row position is ${style.position}`;
      const depth =
        task.dataset.itemIndent ??
        row.getAttribute("aria-level") ??
        style.marginInlineStart;
      if (level !== undefined && level !== depth)
        return "Rows have different nesting levels";
      level = depth;
    }
    return null;
  }

  #readGroup(parent, rows, now) {
    const { id, children } = this.#display.capture(parent);
    const cards = [];
    for (const row of children) {
      if (!(row instanceof HTMLElement)) continue;
      const task = rows.get(row);
      if (!task) continue;
      const labels = readLabels(task);
      const finishBy = readFinishBy(task, labels, now);
      this.#changes.remember(task, labels, finishBy);
      cards.push({ id: this.#display.keyOf(row), labels, finishBy });
    }
    return { id, cards };
  }
}
