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
        difficulty: 6,
        energy: { mental: 8, physical: 1 },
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
        labels: ["i2", "d9", "s10"],
        finishBy: new Date("2027-01-01T12:00Z"),
    };
    const factors = reader.parse(card.labels);
    const early = policy.evaluate(card, factors, new Date("2026-12-31T12:00Z"));
    const later = policy.evaluate(card, factors, new Date("2027-01-01T10:00Z"));
    assert.ok(later.score > early.score);
    assert.equal(factors.importance, 2);
    assert.equal(
        policy.evaluate(card, reader.parse([]), new Date()).score,
        null,
    );
});

test("match scores by ID, preserve ties and leave unrated cards in place", () => {
    const group = {
        id: "work",
        cards: ["a", "b", "c", "d"].map((id) => ({
            id,
            labels: [],
            finishBy: null,
        })),
    };
    const scores = [
        { id: "d", score: 9 },
        { id: "a", score: 0 },
        { id: "c", score: 9 },
    ];
    assert.deepEqual(ranker.rank(group, scores), {
        groupId: "work",
        cardIds: ["c", "b", "d", "a"],
    });
});

test("the distribution is a standalone userscript", async () => {
    const source = await readFile("dist/todoist-priority.user.js", "utf8");
    assert.ok(source.startsWith("// ==UserScript=="));
    assert.ok(source.includes("// ==/UserScript=="));
    assert.doesNotMatch(source, /^\s*(import |export )/m);
    assert.doesNotThrow(() => new Function(source));
});
