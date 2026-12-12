import { currentTime } from "../currentTime.js";
import {
    excludedSelector,
    fallbackTaskSelector,
    isCompleted,
    readFinishBy,
    readLabels,
    rowSelector,
    taskSelector,
} from "./TaskReader.js";

export class BoardChanges {
    #inputs = new WeakMap();

    reset() {
        this.#inputs = new WeakMap();
    }

    rememberSkipped(tasks) {
        for (const task of tasks) {
            this.#inputs.set(task, { skipped: true, depth: this.#depth(task) });
        }
    }

    remember(task, labels, finishBy) {
        this.#inputs.set(task, {
            labels: labels.join(" "),
            finishBy: finishBy?.getTime(),
            depth: this.#depth(task),
        });
    }

    // Filter DOM mutations before notifying the caller.
    // Return a cleanup function for this observer.
    watch(notify) {
        // Our stylesheet lives in the head and our marker is outside this filter.
        const observer = new MutationObserver((records) => {
            if (!window.document || document.hidden) return;
            if (this.hasChanges(records)) notify();
        });
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributeFilter: [
                "datetime",
                "title",
                "aria-label",
                "aria-checked",
                "data-completed",
                "data-action-hint",
                "data-due-date",
                "data-due-datetime",
                "data-deadline",
                "data-label-name",
                "hidden",
                "aria-hidden",
                "aria-level",
                "data-item-indent",
            ],
        });
        return () => observer.disconnect();
    }

    // Check only the cards touched by this batch. Most page changes are
    // Return true if a row or one of its scoring inputs changed.
    hasChanges(records) {
        const touched = new Set();
        for (const record of records) {
            const target = this.#element(record.target);
            if (!target || target.closest('nav, aside, [role="dialog"]'))
                continue;
            const task = this.#ownerOf(target);
            if (task) touched.add(task);
            else if (this.#rowsChanged(record, target)) return true;
        }
        const now = currentTime();
        for (const task of touched) {
            if (this.#inputsChanged(task, now)) return true;
        }
        return false;
    }

    #element(node) {
        return node.nodeType === 1 ? node : node.parentElement;
    }

    #ownerOf(target) {
        // Match the outermost task selected when reading the board.
        let task = target.closest(taskSelector);
        while (task && !this.#inputs.has(task)) {
            const parent = task.parentElement?.closest(taskSelector);
            if (!parent) break;
            task = parent;
        }
        if (task) return task;
        const row = target.closest(rowSelector);
        if (row && this.#inputs.has(row)) return row;
        if (row?.querySelector(fallbackTaskSelector)) return row;
        return null;
    }

    #rowsChanged(record, target) {
        const selector = `${taskSelector},${fallbackTaskSelector}`;
        if (record.type === "attributes") {
            const layout = [
                "hidden",
                "aria-hidden",
                "aria-level",
                "data-item-indent",
            ];
            return (
                layout.includes(record.attributeName) &&
                target.querySelector(selector) !== null
            );
        }
        if (record.type !== "childList") return false;
        for (const node of [...record.addedNodes, ...record.removedNodes]) {
            if (node.nodeType !== 1) continue;
            if (node.matches(selector) || node.querySelector(selector))
                return true;
        }
        return false;
    }

    #inputsChanged(task, now) {
        const previous = this.#inputs.get(task);
        if (task.closest(excludedSelector) || isCompleted(task)) {
            return previous !== undefined;
        }
        if (!previous) return true;
        if (previous.depth !== this.#depth(task)) return true;
        if (previous.skipped) return false;
        const labels = readLabels(task);
        if (labels.join(" ") !== previous.labels) return true;
        const finishBy = readFinishBy(task, labels, now);
        return finishBy?.getTime() !== previous.finishBy;
    }

    #depth(task) {
        return task.dataset.itemIndent ?? task.getAttribute("aria-level");
    }
}
