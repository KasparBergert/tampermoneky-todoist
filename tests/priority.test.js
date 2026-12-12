import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { LabelReader } from "../src/LabelReader.js";
import { PriorityPolicy } from "../src/PriorityPolicy.js";
import { TaskRanker } from "../src/TaskRanker.js";

const reader = new LabelReader();
const policy = new PriorityPolicy();
const ranker = new TaskRanker();

test("zero, time units, rating ranges and step ranges", () => {
    const labels = ["%i0", "d5-7", "%e7-9m", "e1p", "t30m", "s4-8", "home"];
    assert.deepEqual(reader.parse(labels), {
        importance: 0,
        difficulty: { min: 5, max: 7 },
        energy: { mental: { min: 7, max: 9 }, physical: 1 },
        hours: { min: 0.5, max: 0.5 },
        steps: { min: 4, max: 8 },
    });
    assert.deepEqual(reader.parse(["t1-2h"]).hours, { min: 1, max: 2 });
});

test("conflicts and invalid values are unknown, duplicate labels are harmless", () => {
    const invalid = [
        "i2",
        "i5",
        "i2",
        "e11p",
        "e-1m",
        "m7",
        "p2",
        "d9-4",
        "t8",
        "s2.5",
    ];
    assert.deepEqual(reader.parse(invalid), reader.parse([]));
    assert.equal(reader.parse(["i2", "i2", "i2d3"]).importance, 2);
    assert.deepEqual(reader.parse(["e2m", "e3m", "e0p"]).energy, {
        mental: null,
        physical: 0,
    });
});

test("urgency rises without rewriting personal importance", () => {
    const card = {
        id: "a",
        labels: ["i2", "d9", "s10", "t4h"],
        finishBy: new Date("2027-01-01T12:00Z"),
    };
    const factors = reader.parse(card.labels);
    const early = policy.evaluate(card, factors, new Date("2026-12-31T12:00Z"));
    const later = policy.evaluate(card, factors, new Date("2027-01-01T10:00Z"));
    assert.ok(later.scoreRange.min > early.scoreRange.min);
    assert.equal(factors.importance, 2);
    const deadlineOnly = policy.evaluate(card, reader.parse([]), card.finishBy);
    assert.ok(deadlineOnly.scoreRange.min > later.scoreRange.max);
});

const now = new Date("2027-01-01T12:00Z");
function assess(labels, hoursLeft = null) {
    let finishBy = null;
    if (hoursLeft !== null) {
        finishBy = new Date(now.getTime() + hoursLeft * 3_600_000);
    }
    return policy.evaluate({ id: "a", finishBy }, reader.parse(labels), now);
}

test("the oldest missed cutoff wins even by one millisecond", () => {
    const cards = [
        {
            id: "risk",
            labels: ["i10", "t500h"],
            finishBy: new Date(now.getTime() + 1),
        },
        { id: "fixed", labels: [], finishBy: null },
        { id: "cutoff", labels: [], finishBy: now },
        {
            id: "recent",
            labels: ["i10"],
            finishBy: new Date(now.getTime() - 1),
        },
        { id: "old", labels: ["i0"], finishBy: new Date(now.getTime() - 2) },
        { id: "tied", labels: ["i10"], finishBy: now },
        { id: "alsoTied", labels: ["i10"], finishBy: now },
    ];
    const results = cards.map((card) =>
        policy.evaluate(card, reader.parse(card.labels), now),
    );
    const order = ranker.rank({ id: "work", cards }, results.reverse(), now);
    assert.deepEqual(order.cardIds, [
        "old",
        "recent",
        "tied",
        "alsoTied",
        "cutoff",
        "risk",
        "fixed",
    ]);
});

test("every card gets only an ID and range, with neutral defaults", () => {
    const defaults = ["i5", "e5m", "e5p", "d5", "s5-5", "t4h"];
    assert.deepEqual(assess([]), { id: "a", scoreRange: { min: 3, max: 3 } });
    assert.deepEqual(assess(["i1", "i9", "bad"]), assess(defaults));
    assert.deepEqual(assess([], 2), assess(defaults, 2));
    assert.deepEqual(
        policy.evaluate({ id: "a", finishBy: null }, {}),
        assess([]),
    );
    assert.equal(
        assess(["i10"]).scoreRange.min - assess(["i0"]).scoreRange.min,
        1,
    );
    assert.ok(
        assess(["t5h"], 3).scoreRange.min > assess(["t1h"], 3).scoreRange.max,
    );
});

test("each refresh tracks only its earliest future cutoff", () => {
    const batch = new PriorityPolicy();
    for (const ms of [0, -5, 300, 100, 200]) {
        const finishBy = new Date(now.getTime() + ms);
        batch.evaluate({ id: "a", finishBy }, reader.parse([]), now);
    }
    assert.equal(batch.nextRefreshAt, now.getTime() + 100);
    assert.equal(new PriorityPolicy().nextRefreshAt, Infinity);
});

test("undated scores sum the lower and upper contributions independently", () => {
    const labels = ["i1-8", "d2-5", "e1-4m", "e0-9p", "s2-12", "t1-9h"];
    const { min, max } = assess(labels).scoreRange;
    const low = 0.1 + 0.6 + 0.1 + 0.5 + 5 / 17 + 0;
    const high = 0.8 + 0.9 + 1 + 0.8 + 5 / 7 + 0.875;
    assert.ok(Math.abs(min - low) < 1e-10);
    assert.ok(Math.abs(max - high) < 1e-10);
});

test("urgency grows linearly over the minimum duration then exponentially from the cutoff", () => {
    for (const label of ["t2-5h", "t120-600m", "t2h"]) {
        const base = assess([label], 6).scoreRange;
        const cases = [
            [5, 0],
            [2, 0],
            [1.5, 5],
            [1, 10],
            [0.5, 15],
            [0, 20],
            [-12, 20 * Math.SQRT2],
            [-24, 40],
            [-48, 80],
        ];
        for (const [left, expected] of cases) {
            const range = assess([label], left).scoreRange;
            assert.ok(Math.abs(range.min - base.min - expected) < 1e-10);
            assert.ok(Math.abs(range.max - base.max - expected) < 1e-10);
        }
    }
});

test("unknown, zero and very old estimates produce finite scores", () => {
    assert.ok(assess([], 0.5).scoreRange.min > assess([], 1).scoreRange.max);
    assert.ok(
        assess(["t0m"], 0).scoreRange.min > assess(["t0m"], 1).scoreRange.max,
    );
    assert.ok(Number.isFinite(assess(["t0m"], -100_000).scoreRange.max));
});

test("only single step estimates expand by two with a floor of one", () => {
    for (const [single, range] of [
        ["s1", "s1-3"],
        ["s5", "s3-7"],
        ["s10", "s8-12"],
    ]) {
        assert.deepEqual(assess([single]), assess([range]));
        assert.deepEqual(assess([single], 5), assess([range], 5));
    }
    const fixed = assess(["s10-10"]);
    assert.equal(fixed.scoreRange.min, fixed.scoreRange.max);
});

test("a deadline adds only its own points to both score bounds", () => {
    const labels = ["d2-8", "s3-9", "t2-5h"];
    const base = assess(labels).scoreRange;
    for (const [hoursLeft, points] of [
        [10, 6],
        [1, 16],
        [0, 26],
        [-24, 46],
    ]) {
        assert.deepEqual(assess(labels, hoursLeft).scoreRange, {
            min: base.min + points,
            max: base.max + points,
        });
    }
});

test("combine all bounds before taking the midpoint", () => {
    const labels = ["i1-8", "d2-5", "e1-4m", "e0-9p", "s2-12", "t1-9h"];
    const dated = assess(labels, 10);
    const low = assess(["i1", "d5", "e4m", "e9p", "s12-12", "t9h"], 10);
    const high = assess(["i8", "d2", "e1m", "e0p", "s2-2", "t1h"], 10);
    assert.deepEqual(dated.scoreRange, {
        min: low.scoreRange.min,
        max: high.scoreRange.max,
    });
    assert.ok(assess(labels, 0.5).scoreRange.min > high.scoreRange.max);
});

test("persistent work retains remaining hours and never ages into an invented deadline", () => {
    const labels = ["t150-500h", "s10"];
    const undated = assess(labels);
    assert.deepEqual(undated.scoreRange, { min: 2 + 5 / 17, max: 2 + 5 / 13 });
    const tomorrow = new Date(now.getTime() + 86_400_000);
    const factors = reader.parse(labels);
    const card = { id: "a", finishBy: null };
    assert.deepEqual(policy.evaluate(card, factors, tomorrow), undated);
    assert.ok(
        assess(labels, 100).scoreRange.min > assess(labels, 200).scoreRange.max,
    );
    assert.ok(
        assess(labels, -1).scoreRange.min > assess(labels, 0).scoreRange.max,
    );
});

test("rank by midpoint, preserving ties and matching assessments by ID", () => {
    const cards = ["a", "b", "c", "d"].map((id) => ({
        id,
        labels: [],
        finishBy: null,
    }));
    const assessments = [
        { id: "d", scoreRange: { min: 4, max: 4 } },
        { id: "b", scoreRange: { min: 0, max: 10 } },
        { id: "c", scoreRange: { min: 3, max: 9 } },
        { id: "a", scoreRange: { min: 5, max: 5 } },
    ];
    const order = ranker.rank({ id: "work", cards }, assessments, now);
    assert.deepEqual(order.cardIds, ["c", "a", "b", "d"]);
    assert.deepEqual(
        cards.map((card) => card.id),
        ["a", "b", "c", "d"],
    );
});

test("the distribution is a standalone userscript", async () => {
    const source = await readFile("dist/todoist-priority.user.js", "utf8");
    assert.ok(source.startsWith("// ==UserScript=="));
    assert.ok(source.includes("// ==/UserScript=="));
    assert.doesNotMatch(source, /^\s*(import |export )/m);
    assert.doesNotThrow(() => new Function(source));
});
