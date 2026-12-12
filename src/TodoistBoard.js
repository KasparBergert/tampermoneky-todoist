/** @import * as Contracts from './interfaces.js' */

/**
 * @implements {Contracts.TodoistView}
 * @implements {Contracts.BoardDisplay}
 */
export class TodoistBoard {
    #keys = new WeakMap();
    #snapshots = new Map();
    #styles = new Map();
    #nextKey = 0;
    #taskSelector = [
        ".task_list_item",
        ".board_task",
        '[data-testid="task-list-item"]',
        '[data-testid="task-item"]',
        '[data-testid="task-card"]',
        '[data-testid="board-task"]',
        "[data-task-id]",
        "li[data-item-id]",
    ].join(",");
    #labelSelector = [
        "[data-label-name]",
        "[data-label-id]",
        'a[href*="/app/label/"]',
        '[data-testid*="label" i]',
        '[class*="task_label"]',
        ".label",
        ".task_list_item__info_tags",
        '[aria-label^="Label:" i]',
    ].join(",");
    #timeSelector = [
        "[data-due-datetime]",
        "[data-deadline]",
        "[data-due-date]",
        "time[datetime]",
        ".date",
        '[data-testid*="due-date"]',
        '[data-testid*="deadline"]',
        '[data-testid*="task-date"]',
    ].join(",");
    getGroups() {
        this.#snapshots.clear();
        const groups = [];
        for (const [parent, rows] of this.#groupRows()) {
            const reason = this.#skipReason(parent, rows);
            if (reason) {
                console.info("[Todoist priority] 2/6 Skipped group", {
                    cards: rows.size,
                    reason,
                });
                continue;
            }
            groups.push(this.#readGroup(parent, rows));
        }
        for (const id of this.#styles.keys()) {
            if (!this.#snapshots.has(id)) this.#clearOrder(id);
        }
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

    applyOrder(original, next) {
        const id = original.id;
        const snapshot = this.#snapshots.get(id);
        if (!snapshot || next.groupId !== id) return "viewChanged";
        if (!this.#isCurrent(snapshot)) return "viewChanged";
        const previous = this.#styles.get(id);
        const same = original.cards.every(
            (card, i) => card.id === next.cardIds[i],
        );
        if (same) {
            this.#clearOrder(id);
            return previous ? "applied" : "unchanged";
        }
        const css = this.#buildRules(snapshot, original, next);
        const sheet = previous?.sheet ?? document.createElement("style");
        if (sheet.isConnected && sheet.textContent === css) return "unchanged";
        snapshot.parent.setAttribute("data-tm-priority", id);
        sheet.textContent = css;
        if (!sheet.isConnected) document.head.append(sheet);
        this.#styles.set(id, { parent: snapshot.parent, sheet });
        return "applied";
    }

    #keyOf(node) {
        const existing = this.#keys.get(node);
        if (existing) return existing;
        const key = String(++this.#nextKey);
        this.#keys.set(node, key);
        return key;
    }

    #findTasks() {
        const tasks = new Set(document.querySelectorAll(this.#taskSelector));
        const fallback =
            '.task_list_item__content, .task_checkbox, [data-action-hint="task-complete"]';
        for (const child of document.querySelectorAll(fallback)) {
            if (child.closest(this.#taskSelector)) continue;
            const selector =
                'li, [role="listitem"], [data-item-id], [data-draggable-id]';
            const row = child.closest(selector);
            if (row) tasks.add(row);
        }
        return tasks;
    }

    #getRow(task) {
        // Todoist wraps each draggable task in an indexed row of a virtual list.
        const indexedRow = task.closest(
            '[data-testid="virtuoso-item-list"] > [data-item-index]',
        );
        if (
            indexedRow &&
            indexedRow.querySelectorAll(this.#taskSelector).length === 1
        ) {
            return indexedRow;
        }
        const selector =
            'li, [role="listitem"], [data-rbd-draggable-id], [data-draggable-id]';
        const wrapper = task.closest(selector);
        if (!wrapper || wrapper === task) return task;
        if (wrapper.querySelectorAll(this.#taskSelector).length > 1)
            return task;
        return wrapper;
    }

    #groupRows() {
        const groups = new Map();
        const tasks = this.#findTasks();
        console.info(
            "[Todoist priority] 2/6 Task elements matched",
            tasks.size,
        );
        for (const task of tasks) {
            if (
                task.closest(
                    '[hidden], [aria-hidden="true"], [role="dialog"], nav, aside',
                )
            )
                continue;
            if (task.parentElement?.closest(this.#taskSelector)) continue;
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
        if (
            layout.display.includes("flex") &&
            layout.flexDirection !== "column"
        ) {
            return `Flex direction is ${layout.flexDirection}`;
        }
        if (
            !["block", "flow-root", "flex", "inline-flex"].includes(
                layout.display,
            )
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

    #readGroup(parent, rows) {
        const id = this.#keyOf(parent);
        const children = [...parent.children];
        const cards = [];
        for (const row of children) {
            if (!(row instanceof HTMLElement)) continue;
            const task = rows.get(row);
            if (!task) continue;
            const labels = this.#readLabels(task);
            const finishBy = this.#readFinishBy(task, labels);
            cards.push({ id: this.#keyOf(row), labels, finishBy });
        }
        this.#snapshots.set(id, { parent, children });
        return { id, cards };
    }

    #readLabels(task) {
        const labels = new Set();
        for (const node of task.querySelectorAll(this.#labelSelector)) {
            if (!this.#belongsTo(task, node)) continue;
            this.#addTokens(node.dataset.labelName, labels);
            this.#addTokens(node.getAttribute("aria-label"), labels);
            this.#addTokens(node.title, labels);
            this.#addTokens(node.textContent, labels);
        }
        this.#collectInlineLabels(task, labels);
        return [...labels];
    }

    // Some layouts use generated class names on every label.
    #collectInlineLabels(task, labels) {
        for (const leaf of task.querySelectorAll("span, a, button")) {
            if (leaf.childElementCount) continue;
            if (!this.#belongsTo(task, leaf)) continue;
            if (
                leaf.closest(
                    ".task_content, .task_description, [contenteditable]",
                )
            )
                continue;
            const text = leaf.textContent?.trim();
            if (text && /^[@%]?(?:[idets]\d|by_)\S*$/i.test(text))
                this.#addTokens(text, labels);
        }
    }

    #belongsTo(task, node) {
        const owner = node.closest(this.#taskSelector);
        return !owner || owner === task;
    }

    #addTokens(text, labels) {
        if (!text) return;
        for (const token of text.toLowerCase().split(/[\s,;]+/)) {
            const name = token.replace(/^[@%]/, "");
            if (name) labels.add(name);
        }
    }

    #readFinishBy(task, labels) {
        const deadlines = labels.filter((label) =>
            /^by_\d{4}-\d\d-\d\d_\d{4}$/.test(label),
        );
        if (deadlines.length > 1) return null;
        if (deadlines.length === 1) {
            const [, day, time] = deadlines[0].split("_");
            return this.#parseTime(
                `${day}T${time.slice(0, 2)}:${time.slice(2)}`,
            );
        }
        for (const node of task.querySelectorAll(this.#timeSelector)) {
            if (!this.#belongsTo(task, node)) continue;
            const values = [
                node.dataset.dueDatetime,
                node.dataset.deadline,
                node.dataset.dueDate,
                node.getAttribute("datetime"),
                node.getAttribute("aria-label"),
                node.title,
                node.textContent,
            ];
            for (const value of values) {
                const date = this.#parseTime(value);
                if (date) return date;
            }
        }
        return null;
    }

    #parseTime(text) {
        if (!text) return null;
        const iso = text
            .trim()
            .match(
                /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?$/i,
            );
        if (iso) {
            const date = new Date(iso[0]);
            return Number.isNaN(date.getTime()) ? null : date;
        }
        const relative = text.match(
            /\b(today|tomorrow|yesterday)\b.*?(\d{1,2}):(\d\d)\s*(am|pm)?/i,
        );
        if (!relative) return null;
        const [, day, hour, minute, suffix] = relative;
        let h = Number(hour);
        if (h > 23 || Number(minute) > 59) return null;
        if (suffix) h = (h % 12) + (suffix.toLowerCase() === "pm" ? 12 : 0);
        const date = new Date();
        const offset = { today: 0, tomorrow: 1, yesterday: -1 };
        date.setDate(date.getDate() + offset[day.toLowerCase()]);
        date.setHours(h, Number(minute), 0, 0);
        return date;
    }

    #isCurrent({ parent, children }) {
        if (!parent.isConnected || parent.children.length !== children.length)
            return false;
        return children.every((row, i) => row === parent.children[i]);
    }
    // Only change visual order. Preserve React's nodes and all non-card slots.
    #buildRules(snapshot, original, next) {
        const selector = `[data-tm-priority="${original.id}"]`;
        const rules = [
            `${selector} { display:flex !important; flex-direction:column !important; }`,
        ];
        const positions = new Map();
        for (const [index, node] of snapshot.children.entries()) {
            positions.set(this.#keyOf(node), index + 1);
        }
        const target = new Map();
        for (const [i, card] of original.cards.entries()) {
            const slot = positions.get(card.id);
            if (slot !== undefined) target.set(next.cardIds[i], slot);
        }
        for (const [key, index] of positions) {
            const place = target.get(key) ?? index;
            rules.push(
                `${selector} > :nth-child(${index}) { order:${place} !important; }`,
            );
        }
        return rules.join("\n");
    }

    #clearOrder(id) {
        const previous = this.#styles.get(id);
        if (!previous) return;
        previous.sheet.remove();
        previous.parent.removeAttribute("data-tm-priority");
        this.#styles.delete(id);
    }
}
