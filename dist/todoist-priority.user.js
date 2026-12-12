// ==UserScript==
// @name         Todoist · Personal priority
// @namespace    local.todoist.personal-priority
// @version      1.1.5
// @description  Rank visible Todoist tasks by labels and time left, locally in this tab.
// @match        https://app.todoist.com/app/*
// @match        https://todoist.com/app/*
// @match        https://www.todoist.com/app/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==

/*
 * Create a task in Todoist and add labels in Quick Add. Try %i5 for importance,
 * %d4 for difficulty, %e7m for mental energy, %e2p for physical energy,
 * %t3h for estimated time and %s6 for the number of steps. Rate importance,
 * difficulty and energy from 0 to 10. For minutes use %t30m. Ranges such as
 * %d5-7, %e4-6m, %s4-8 and %t1-2h use the midpoint. Omit unknown values.
 *
 * The script ranks tasks in each visible group by importance, effort and urgency.
 * Set a due date with a time or use %by_2027-01-30_1430 for January 30, 2027 at
 * 14:30 local time. Priority increases as the finish time approaches. Rankings
 * refresh when tasks change and every minute. Tasks without a valid scoring label
 * stay in place. Only browsers running the script show the new order.
 */
(() => {
  // src/RefreshSource.js
  var RefreshSource = class {
    watch(refresh) {
      let pending;
      let cycle = 0;
      function run(trigger) {
        pending = void 0;
        if (document.hidden) {
          console.info("[Todoist priority] 1/6 Refresh paused while tab is hidden");
          return;
        }
        const title = `[Todoist priority] 1/6 Refresh #${++cycle} \xB7 ${trigger}`;
        if (cycle === 1)
          console.group(title);
        else
          console.groupCollapsed(title);
        try {
          refresh();
        } catch (error) {
          console.error("[Todoist priority] Refresh failed", error);
        } finally {
          console.groupEnd();
        }
      }
      function schedule(trigger) {
        if (pending === void 0)
          pending = window.setTimeout(() => run(trigger), 100);
      }
      const observer = new MutationObserver(() => schedule("page changed"));
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributeFilter: [
          "datetime",
          "title",
          "aria-label",
          "data-due-date",
          "data-due-datetime",
          "data-deadline",
          "data-label-name",
          "hidden",
          "aria-hidden",
          "aria-level",
          "data-item-index",
          "data-item-indent"
        ]
      });
      const timer = window.setInterval(() => schedule("minute timer"), 6e4);
      const visibilityChanged = () => schedule("tab visibility changed");
      document.addEventListener("visibilitychange", visibilityChanged);
      run("startup");
      return () => {
        observer.disconnect();
        window.clearTimeout(pending);
        window.clearInterval(timer);
        document.removeEventListener("visibilitychange", visibilityChanged);
      };
    }
  };

  // src/TodoistBoard.js
  var TodoistBoard = class {
    #keys = /* @__PURE__ */ new WeakMap();
    #snapshots = /* @__PURE__ */ new Map();
    #styles = /* @__PURE__ */ new Map();
    #nextKey = 0;
    #taskSelector = [
      ".task_list_item",
      ".board_task",
      '[data-testid="task-list-item"]',
      '[data-testid="task-item"]',
      '[data-testid="task-card"]',
      '[data-testid="board-task"]',
      "[data-task-id]",
      "li[data-item-id]"
    ].join(",");
    #labelSelector = [
      "[data-label-name]",
      "[data-label-id]",
      'a[href*="/app/label/"]',
      '[data-testid*="label" i]',
      '[class*="task_label"]',
      ".label",
      ".task_list_item__info_tags",
      '[aria-label^="Label:" i]'
    ].join(",");
    #timeSelector = [
      "[data-due-datetime]",
      "[data-deadline]",
      "[data-due-date]",
      "time[datetime]",
      ".date",
      '[data-testid*="due-date"]',
      '[data-testid*="deadline"]',
      '[data-testid*="task-date"]'
    ].join(",");
    getGroups() {
      this.#snapshots.clear();
      const groups = [];
      for (const [parent, rows] of this.#groupRows()) {
        const reason = this.#skipReason(parent, rows);
        if (reason) {
          console.info("[Todoist priority] 2/6 Skipped group", { cards: rows.size, reason });
          continue;
        }
        groups.push(this.#readGroup(parent, rows));
      }
      for (const id of this.#styles.keys()) {
        if (!this.#snapshots.has(id))
          this.#clearOrder(id);
      }
      const cards = groups.reduce((count, group) => count + group.cards.length, 0);
      console.info("[Todoist priority] 2/6 Read board", { groups: groups.length, cards });
      if (!cards)
        console.warn("[Todoist priority] 2/6 No sortable cards. Waiting for changes.");
      return groups;
    }
    applyOrder(original, next) {
      const id = original.id;
      const snapshot = this.#snapshots.get(id);
      if (!snapshot || next.groupId !== id) return "viewChanged";
      if (!this.#isCurrent(snapshot)) return "viewChanged";
      const previous = this.#styles.get(id);
      const same = original.cards.every((card, i) => card.id === next.cardIds[i]);
      if (same) {
        this.#clearOrder(id);
        return previous ? "applied" : "unchanged";
      }
      const css = this.#buildRules(snapshot, original, next);
      const sheet = previous?.sheet ?? document.createElement("style");
      if (sheet.isConnected && sheet.textContent === css) return "unchanged";
      snapshot.parent.setAttribute("data-tm-priority", id);
      sheet.textContent = css;
      if (!sheet.isConnected)
        document.head.append(sheet);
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
      const fallback = '.task_list_item__content, .task_checkbox, [data-action-hint="task-complete"]';
      for (const child of document.querySelectorAll(fallback)) {
        if (child.closest(this.#taskSelector)) continue;
        const selector = 'li, [role="listitem"], [data-item-id], [data-draggable-id]';
        const row = child.closest(selector);
        if (row)
          tasks.add(row);
      }
      return tasks;
    }
    #getRow(task) {
      const indexedRow = task.closest('[data-testid="virtuoso-item-list"] > [data-item-index]');
      if (indexedRow && indexedRow.querySelectorAll(this.#taskSelector).length === 1) {
        return indexedRow;
      }
      const selector = 'li, [role="listitem"], [data-rbd-draggable-id], [data-draggable-id]';
      const wrapper = task.closest(selector);
      if (!wrapper || wrapper === task) return task;
      if (wrapper.querySelectorAll(this.#taskSelector).length > 1) return task;
      return wrapper;
    }
    #groupRows() {
      const groups = /* @__PURE__ */ new Map();
      const tasks = this.#findTasks();
      console.info("[Todoist priority] 2/6 Task elements matched", tasks.size);
      for (const task of tasks) {
        if (task.closest('[hidden], [aria-hidden="true"], [role="dialog"], nav, aside')) continue;
        if (task.parentElement?.closest(this.#taskSelector)) continue;
        const row = this.#getRow(task);
        const parent = row.parentElement;
        if (!parent || parent === document.body) continue;
        const rows = groups.get(parent) ?? /* @__PURE__ */ new Map();
        rows.set(row, task);
        groups.set(parent, rows);
      }
      return groups;
    }
    #skipReason(parent, rows) {
      const layout = getComputedStyle(parent);
      if (layout.display.includes("flex") && layout.flexDirection !== "column") {
        return "Flex direction is " + layout.flexDirection;
      }
      if (!["block", "flow-root", "flex", "inline-flex"].includes(layout.display)) {
        return "Unsupported layout " + layout.display;
      }
      let level;
      for (const [row, task] of rows) {
        const style = getComputedStyle(row);
        if (["absolute", "fixed"].includes(style.position)) return "Row position is " + style.position;
        const depth = task.dataset.itemIndent ?? row.getAttribute("aria-level") ?? style.marginInlineStart;
        if (level !== void 0 && level !== depth) return "Rows have different nesting levels";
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
      const labels = /* @__PURE__ */ new Set();
      for (const node of task.querySelectorAll(this.#labelSelector)) {
        if (!this.#belongsTo(task, node)) continue;
        this.#addTokens(node.dataset.labelName, labels);
        this.#addTokens(node.getAttribute("aria-label"), labels);
        this.#addTokens(node.title, labels);
        this.#addTokens(node.textContent, labels);
      }
      for (const leaf of task.querySelectorAll("span, a, button")) {
        if (leaf.childElementCount) continue;
        if (!this.#belongsTo(task, leaf)) continue;
        if (leaf.closest(".task_content, .task_description, [contenteditable]")) continue;
        const text = leaf.textContent?.trim();
        if (text && /^[@%]?(?:[idempts]\d|by_)\S*$/i.test(text))
          this.#addTokens(text, labels);
      }
      return [...labels];
    }
    #belongsTo(task, node) {
      const owner = node.closest(this.#taskSelector);
      return !owner || owner === task;
    }
    #addTokens(text, labels) {
      if (!text) return;
      for (const token of text.toLowerCase().split(/[\s,;]+/)) {
        const name = token.replace(/^[@%]/, "");
        if (name)
          labels.add(name);
      }
    }
    #readFinishBy(task, labels) {
      const deadlines = labels.filter((label) => /^by_\d{4}-\d\d-\d\d_\d{4}$/.test(label));
      if (deadlines.length > 1) return null;
      if (deadlines.length === 1) {
        const [, day, time] = deadlines[0].split("_");
        return this.#parseTime(day + "T" + time.slice(0, 2) + ":" + time.slice(2));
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
          node.textContent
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
      const iso = text.trim().match(/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?$/i);
      if (iso) {
        const date2 = new Date(iso[0]);
        return Number.isNaN(date2.getTime()) ? null : date2;
      }
      const relative = text.match(/\b(today|tomorrow|yesterday)\b.*?(\d{1,2}):(\d\d)\s*(am|pm)?/i);
      if (!relative) return null;
      const [, day, hour, minute, suffix] = relative;
      let h = Number(hour);
      if (h > 23 || Number(minute) > 59) return null;
      if (suffix)
        h = h % 12 + (suffix.toLowerCase() === "pm" ? 12 : 0);
      const date = /* @__PURE__ */ new Date();
      const offset = { today: 0, tomorrow: 1, yesterday: -1 };
      date.setDate(date.getDate() + offset[day.toLowerCase()]);
      date.setHours(h, Number(minute), 0, 0);
      return date;
    }
    #isCurrent({ parent, children }) {
      if (!parent.isConnected || parent.children.length !== children.length) return false;
      return children.every((row, i) => row === parent.children[i]);
    }
    // Only change visual order. Preserve React's nodes and all non-card slots.
    #buildRules(snapshot, original, next) {
      const selector = '[data-tm-priority="' + original.id + '"]';
      const rules = [selector + " { display:flex !important; flex-direction:column !important; }"];
      const positions = /* @__PURE__ */ new Map();
      snapshot.children.forEach((node, i) => positions.set(this.#keyOf(node), i + 1));
      const target = /* @__PURE__ */ new Map();
      original.cards.forEach((card, i) => {
        const slot = positions.get(card.id);
        if (slot !== void 0)
          target.set(next.cardIds[i], slot);
      });
      for (const [key, index] of positions) {
        const place = target.get(key) ?? index;
        rules.push(selector + " > :nth-child(" + index + ") { order:" + place + " !important; }");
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
  };

  // src/LabelReader.js
  var LabelReader = class {
    parse(labels) {
      const entries = this.#collectValues(labels);
      return {
        importance: this.#rating(entries.get("i")),
        difficulty: this.#rating(entries.get("d")),
        mental: this.#rating(entries.get("m")),
        physical: this.#rating(entries.get("p")),
        hours: this.#duration(entries.get("t")),
        steps: this.#range(entries.get("s"), true)
      };
    }
    #collectValues(labels) {
      const entries = /* @__PURE__ */ new Map();
      for (const raw of labels) {
        const token = raw.trim().toLowerCase().replace(/^[@%]/, "");
        const label = token.replace(/^e(\d+(?:-\d+)?)([mp])$/, "$2$1");
        const match = /^([idmpts])(\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?[hm]?)$/.exec(label);
        if (!match) continue;
        const [, key, text] = match;
        if (entries.has(key) && entries.get(key) !== text) {
          entries.set(key, void 0);
        } else {
          entries.set(key, text);
        }
      }
      return entries;
    }
    #range(text, integers) {
      if (!text) return null;
      const match = /^(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?$/.exec(text);
      if (!match) return null;
      const min = Number(match[1]);
      const max = Number(match[2] ?? match[1]);
      if (!Number.isFinite(max) || max < min) return null;
      if (integers && !Number.isSafeInteger(min)) return null;
      if (integers && !Number.isSafeInteger(max)) return null;
      return { min, max };
    }
    #rating(text) {
      const range = this.#range(text, true);
      if (!range || range.max > 10) return null;
      return Math.round((range.min + range.max) / 2);
    }
    #duration(text) {
      if (!text || !/[hm]$/.test(text)) return null;
      const range = this.#range(text.slice(0, -1), false);
      if (!range) return null;
      const scale = text.endsWith("m") ? 60 : 1;
      return { min: range.min / scale, max: range.max / scale };
    }
  };

  // src/PriorityPolicy.js
  var PriorityPolicy = class {
    evaluate(card, factors, now) {
      const score = this.#calculateScore(factors, card.finishBy, now);
      return { id: card.id, score };
    }
    #midpoint(range, fallback) {
      if (!range) return fallback;
      return range.min + (range.max - range.min) / 2;
    }
    #calculateScore(factors, finishBy, now) {
      if (Object.values(factors).every((value) => value === null)) return null;
      const importance = factors.importance ?? 5;
      const difficulty = factors.difficulty ?? 5;
      const mental = factors.mental ?? 5;
      const physical = factors.physical ?? 5;
      const steps = Math.min(10, this.#midpoint(factors.steps, 5));
      const hours = this.#midpoint(factors.hours, 1);
      const effort = (difficulty + mental + physical + steps + Math.min(hours, 10)) / 5;
      const base = importance + (5 - effort) * 0.1;
      if (!finishBy) return base;
      const left = Math.max(0, (finishBy.getTime() - now.getTime()) / 36e5);
      const windowHours = Math.max(1, hours) + (difficulty + steps) / 4;
      const pressure = windowHours / (windowHours + left);
      return base + pressure * (3 + (difficulty + steps) / 4);
    }
  };

  // src/TaskRanker.js
  var TaskRanker = class {
    rank(group, assessments) {
      const scores = new Map(assessments.map((item) => [item.id, item.score]));
      const cardIds = group.cards.map((card) => card.id);
      const ranked = [];
      const slots = [];
      for (const [index, id] of cardIds.entries()) {
        const score = scores.get(id);
        if (score == null) continue;
        slots.push(index);
        ranked.push({ id, score });
      }
      ranked.sort((a, b) => b.score - a.score);
      for (const [index, slot] of slots.entries()) {
        cardIds[slot] = ranked[index].id;
      }
      return { groupId: group.id, cardIds };
    }
  };

  // src/main.js
  function main() {
    console.info("[Todoist priority] Script loaded");
    const source = new RefreshSource();
    const board = new TodoistBoard();
    const reader = new LabelReader();
    const policy = new PriorityPolicy();
    const ranker = new TaskRanker();
    function refresh() {
      const now = /* @__PURE__ */ new Date();
      for (const group of board.getGroups()) {
        const assessments = [];
        for (const card of group.cards) {
          const factors = reader.parse(card.labels);
          console.info("[Todoist priority] 3/6 Parsed labels", {
            card: card.id,
            tokens: card.labels.length,
            factors
          });
          const assessment = policy.evaluate(card, factors, now);
          console.info("[Todoist priority] 4/6 Priority", {
            card: card.id,
            finishBy: card.finishBy,
            score: assessment.score ?? "Unscored \u2014 no valid priority labels"
          });
          assessments.push(assessment);
        }
        const order = ranker.rank(group, assessments);
        console.info("[Todoist priority] 5/6 Ranked cards", {
          group: group.id,
          original: group.cards.map((card) => card.id),
          ranked: order.cardIds
        });
        const outcome = board.applyOrder(group, order);
        console.info("[Todoist priority] 6/6 Display", { group: group.id, outcome });
        if (outcome === "viewChanged") return;
      }
    }
    return source.watch(refresh);
  }
  main();
})();
