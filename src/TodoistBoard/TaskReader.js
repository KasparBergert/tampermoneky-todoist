export const fallbackTaskSelector =
    '.task_list_item__content, .task_checkbox, [data-action-hint="task-complete"]';
export const rowSelector =
    'li, [role="listitem"], [data-item-id], [data-draggable-id]';
export const excludedSelector =
    '[hidden], [aria-hidden="true"], [role="dialog"], nav, aside';
export const taskSelector = [
    ".task_list_item",
    ".board_task",
    '[data-testid="task-list-item"]',
    '[data-testid="task-item"]',
    '[data-testid="task-card"]',
    '[data-testid="board-task"]',
    "[data-task-id]",
    "li[data-item-id]",
].join(",");
const labelSelector = [
    "[data-label-name]",
    "[data-label-id]",
    'a[href*="/app/label/"]',
    '[data-testid*="label" i]',
    '[class*="task_label"]',
    ".label",
    ".task_list_item__info_tags",
    '[aria-label^="Label:" i]',
].join(",");
const timeSelector = [
    "[data-due-datetime]",
    "[data-deadline]",
    "[data-due-date]",
    "time[datetime]",
    ".date",
    '[data-testid*="due-date"]',
    '[data-testid*="deadline"]',
    '[data-testid*="task-date"]',
].join(",");

// Check the card and its own completion control.
// A checked child task does not complete its parent.
export function isCompleted(task) {
    if (task.matches('[data-completed="true"], .task_list_item--completed'))
        return true;
    const checked = task.querySelector(
        '[role="checkbox"][aria-checked="true"], .task_checkbox[aria-checked="true"], [data-action-hint="task-uncomplete"]',
    );
    return checked !== null && belongsTo(task, checked);
}

// Collect scoring labels from the card, including inline labels.
// Return sorted tokens so markup changes do not affect comparisons.
export function readLabels(task) {
    const labels = new Set();
    for (const node of task.querySelectorAll(labelSelector)) {
        if (!belongsTo(task, node)) continue;
        addTokens(node.dataset.labelName, labels);
        addTokens(node.getAttribute("aria-label"), labels);
        addTokens(node.title, labels);
        addTokens(node.textContent, labels);
    }
    collectInlineLabels(task, labels);
    return [...labels]
        .filter((label) => /^(?:[idets]\d|by_)/.test(label))
        .sort((a, b) => a.localeCompare(b));
}

// Some layouts use generated class names on every label.
function collectInlineLabels(task, labels) {
    for (const leaf of task.querySelectorAll("span, a, button")) {
        if (leaf.childElementCount) continue;
        if (!belongsTo(task, leaf)) continue;
        if (leaf.closest(".task_content, .task_description, [contenteditable]"))
            continue;
        const text = leaf.textContent?.trim();
        if (text && /^[@%]?(?:[idets]\d|by_)\S*$/i.test(text))
            addTokens(text, labels);
    }
}

function belongsTo(task, node) {
    const owner = node.closest(taskSelector);
    return !owner || owner === task;
}

function addTokens(text, labels) {
    if (!text) return;
    for (const token of text.toLowerCase().split(/[\s,;]+/)) {
        const name = token.replace(/^[@%]/, "");
        if (name) labels.add(name);
    }
}

// Prefer an explicit override over a hard deadline or timed due date.
// Return null for conflicting overrides or a missing cutoff.
export function readFinishBy(task, labels, now) {
    const deadlines = labels.filter((label) =>
        /^by_\d{4}-\d\d-\d\d_\d{4}$/.test(label),
    );
    if (deadlines.length > 1) return null;
    if (deadlines.length === 1) {
        const [, day, time] = deadlines[0].split("_");
        return parseTime(`${day}T${time.slice(0, 2)}:${time.slice(2)}`, now);
    }

    // A scheduled session can appear before the real deadline in the DOM.
    const hard = parseDeadline(task.dataset.deadline, now);
    return hard ?? findDeadlineOrDueTime(task, now);
}

function findDeadlineOrDueTime(task, now) {
    let due =
        parseTime(task.dataset.dueDatetime, now) ??
        parseTime(task.dataset.dueDate, now);
    for (const node of task.querySelectorAll(timeSelector)) {
        if (!belongsTo(task, node)) continue;
        const deadline = parseDeadline(node.dataset.deadline, now);
        if (deadline) return deadline;
        const marked = node.closest(
            '[data-testid*="deadline"], [data-deadline]',
        );
        const isDeadline = marked && marked !== task;
        if (!isDeadline) {
            due ??= readNodeTime(node, now, false);
            continue;
        }
        const date = readNodeTime(node, now, true);
        if (date) return date;
    }
    return due;
}

function readNodeTime(node, now, hardDeadline) {
    const values = [
        node.dataset.dueDatetime,
        node.dataset.dueDate,
        node.getAttribute("datetime"),
        node.getAttribute("aria-label"),
        node.title,
        node.textContent,
    ];
    for (const value of values) {
        const date = hardDeadline
            ? parseDeadline(value, now)
            : parseTime(value, now);
        if (date) return date;
    }
    return null;
}

function parseDeadline(text, now) {
    if (!text) return null;
    const timed = parseTime(text, now);
    if (timed) return timed;
    const day = text.trim();
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) return null;
    const date = new Date(`${day}T00:00`);
    if (Number.isNaN(date.getTime())) return null;
    if (date.getDate() !== Number(day.slice(-2))) return null;
    // Advance the local calendar day even across a daylight saving change.
    date.setDate(date.getDate() + 1);
    return date;
}

function parseTime(text, now) {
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
    const date = new Date(now);
    const offset = { today: 0, tomorrow: 1, yesterday: -1 };
    date.setDate(date.getDate() + offset[day.toLowerCase()]);
    date.setHours(h, Number(minute), 0, 0);
    return date;
}
