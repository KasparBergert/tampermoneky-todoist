/** @import * as Contracts from './interfaces.js' */

/**
 * @implements {Contracts.PriorityPolicy}
 */
export class PriorityPolicy {
    evaluate(card, factors, now) {
        const score = this.#calculateScore(factors, card.finishBy, now);
        return { id: card.id, score };
    }

    #midpoint(range, fallback) {
        if (!range) return fallback;
        return range.min + (range.max - range.min) / 2;
    }

    #calculateScore(factors, finishBy, now) {
        if (Object.values(factors).every((value) => value === null))
            return null;
        const importance = factors.importance ?? 5;
        const difficulty = factors.difficulty ?? 5;
        const mental = factors.energy?.mental ?? 5;
        const physical = factors.energy?.physical ?? 5;
        const steps = Math.min(10, this.#midpoint(factors.steps, 5));
        const hours = this.#midpoint(factors.hours, 1);
        const effort =
            (difficulty + mental + physical + steps + Math.min(hours, 10)) / 5;
        const base = importance + (5 - effort) * 0.1;
        if (!finishBy) return base;
        // Larger, harder tasks need an earlier start as their finish time approaches.
        const left = Math.max(
            0,
            (finishBy.getTime() - now.getTime()) / 3_600_000,
        );
        const windowHours = Math.max(1, hours) + (difficulty + steps) / 4;
        const pressure = windowHours / (windowHours + left);
        return base + pressure * (3 + (difficulty + steps) / 4);
    }
}
