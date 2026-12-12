import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { JSDOM } from "jsdom/lib/api.js";

const script = readFileSync("dist/todoist-priority.user.js", "utf8");

function openBoard(t) {
    const { window } = new JSDOM(
        `
        <nav>Sidebar</nav>
        <section style="display:block">
          <div data-task-id="a"><span class="task_content">First</span><span class="label">i1</span></div>
          <div data-task-id="b"><span class="label">i8</span></div>
        </section>`,
        { runScripts: "outside-only", pretendToBeVisual: true },
    );
    t.after(() => window.close());
    const { document } = window;
    const list = document.querySelector("section");
    const scans = [];
    const select = document.querySelectorAll.bind(document);
    document.querySelectorAll = (selector) => {
        if (selector.includes("[data-task-id]")) scans.push(selector);
        return select(selector);
    };
    window.console.info = () => undefined;
    window.console.group = window.console.groupCollapsed = () => undefined;
    window.eval(script);
    assert.equal(scans.length, 1);
    return { window, document, list, scans, first: list.firstElementChild };
}

test("sidebar and highlight changes do not rescan the board", async (t) => {
    const { document, first, scans } = openBoard(t);
    document.querySelector("nav").textContent = "Sidebar tooltip";
    await wait(300);
    const sidebar = scans.length;
    first.querySelector(".task_content").innerHTML = "<mark>First</mark>";
    first.setAttribute("aria-label", "Selected");
    await wait(300);
    assert.deepEqual([sidebar, scans.length], [1, 1]);
});

test("scrolling and equivalent label renders do not trigger ranking", async (t) => {
    const { window, first, scans } = openBoard(t);
    first.setAttribute("data-item-index", "12");
    window.dispatchEvent(new window.Event("scroll"));
    await wait(300);
    const scroll = scans.length;
    first.querySelector(".label").textContent = "i1";
    await wait(300);
    assert.deepEqual([scroll, scans.length], [1, 1]);
});

test("label edits, deadlines, completion and row changes refresh order", async (t) => {
    const { window, list, first, scans } = openBoard(t);
    const order = () => window.getComputedStyle(first).order;
    assert.equal(order(), "2");
    first.querySelector(".label").textContent = "i10";
    await wait(300);
    assert.notEqual(order(), "2");
    list.lastElementChild.dataset.deadline = "2020-01-02";
    await wait(300);
    assert.equal(order(), "2");
    list.lastElementChild.dataset.completed = "true";
    await wait(300);
    assert.notEqual(order(), "2");
    list.insertAdjacentHTML(
        "beforeend",
        '<div data-task-id="c" data-deadline="2019-01-01"></div>',
    );
    await wait(300);
    assert.equal(order(), "3");
    list.lastElementChild.remove();
    await wait(300);
    assert.notEqual(order(), "3");
    assert.equal(scans.length, 6);
});

test("virtual row changes settle once after continuous scrolling", async (t) => {
    const { list, window, scans } = openBoard(t);
    for (let i = 0; i < 4; i++) {
        list.lastElementChild.outerHTML = `<div data-task-id="row-${i}"></div>`;
        list.dispatchEvent(new window.Event("scroll"));
        await wait(120);
    }
    await wait(300);
    assert.equal(scans.length, 2);
});

test("highlights in nested task markup and skipped layouts stay local", async (t) => {
    const { first, document, scans } = openBoard(t);
    first.innerHTML =
        '<div data-task-id="nested"><span class="task_content">First</span></div>';
    document.body.insertAdjacentHTML(
        "beforeend",
        '<section style="display:grid"><div data-task-id="ignored"><span>Ignored</span></div></section>',
    );
    await wait(300);
    const before = scans.length;
    first.querySelector(".task_content").innerHTML = "<mark>First</mark>";
    await wait(300);
    const afterNested = scans.length;
    document.querySelector('[data-task-id="ignored"] span').title = "Highlight";
    await wait(300);
    assert.deepEqual([afterNested, scans.length], [before, before]);
});
