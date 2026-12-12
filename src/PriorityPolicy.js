/** @import * as Contracts from './interfaces.js' */
import { currentTime } from "./currentTime.js";

const DAY_HOURS = 8;
const DEADLINE_POINTS = 6;
const PRESSURE_POINTS = 20;
const DOUBLING_HOURS = 24;
const MAX_DOUBLINGS = 32;

function fixed(value) {
    return { min: value, max: value };
}

function rating(value) {
    if (typeof value === "number") return fixed(value);
    return value ?? fixed(5);
}

function sumRanges(ranges) {
    const min = ranges.reduce((sum, range) => sum + range.min, 0);
    const max = ranges.reduce((sum, range) => sum + range.max, 0);
    return { min, max };
}

/** @implements {Contracts.PriorityPolicy} */
export class PriorityPolicy {
    // One policy per refresh, shared by all visible groups.
    nextRefreshAt = Infinity;

    evaluate(card, factors, now = currentTime()) {
        // Fill missing estimates before scoring.
        const hours = factors.hours ?? fixed(DAY_HOURS / 2);
        const steps = this.#stepRange(factors.steps);
        const difficulty = rating(factors.difficulty);

        // Personal importance and energy costs.
        const importance = this.#importanceScore(rating(factors.importance));
        const mental = this.#energyScore(rating(factors.energy?.mental));
        const physical = this.#energyScore(rating(factors.energy?.physical));

        // Count workload once, separately from time pressure.
        const workload = card.finishBy
            ? this.#workloadScore(difficulty, steps, hours)
            : this.#undatedScore(difficulty, steps, hours);
        const deadline = this.#deadlineScore(card.finishBy, hours.min, now);

        // Add the lower and upper bounds independently.
        const scoreRange = sumRanges([
            importance,
            mental,
            physical,
            workload,
            deadline,
        ]);
        return { id: card.id, scoreRange };
    }

    #stepRange(steps) {
        if (steps == null) return fixed(5);
        if (typeof steps === "number") {
            return { min: Math.max(1, steps - 2), max: steps + 2 };
        }
        return { min: Math.max(1, steps.min), max: Math.max(1, steps.max) };
    }

    #importanceScore({ min, max }) {
        return { min: min / 10, max: max / 10 };
    }

    #energyScore({ min, max }) {
        return { min: (10 - max) / 10, max: (10 - min) / 10 };
    }

    #undatedScore(difficulty, steps, hours) {
        return sumRanges([
            this.#difficultyScore(difficulty),
            this.#stepsScore(steps),
            this.#durationScore(hours),
        ]);
    }

    #difficultyScore({ min, max }) {
        return { min: 1 - max / 10, max: 1 - min / 10 };
    }

    #stepsScore({ min, max }) {
        return { min: 5 / (5 + max), max: 5 / (5 + min) };
    }

    #durationScore({ min, max }) {
        return {
            min: 1 - Math.min(max / DAY_HOURS, 1),
            max: 1 - Math.min(min / DAY_HOURS, 1),
        };
    }

    #workloadScore(difficulty, steps, hours) {
        // Dated work gets a small boost for a longer lead time.
        const shortest = hours.min + (difficulty.min + steps.min) / 4;
        const longest = hours.max + (difficulty.max + steps.max) / 4;
        return {
            min: shortest / (shortest + DAY_HOURS),
            max: longest / (longest + DAY_HOURS),
        };
    }

    #deadlineScore(finishBy, minimumHours, now) {
        if (!finishBy) return fixed(0);
        const cutoff = finishBy.getTime();
        const hoursLeft = (cutoff - now.getTime()) / 3_600_000;
        if (hoursLeft > 0) {
            this.nextRefreshAt = Math.min(this.nextRefreshAt, cutoff);
            const windowHours = Math.max(minimumHours, 1 / 60);
            const progress = Math.max(0, 1 - hoursLeft / windowHours);
            return fixed(DEADLINE_POINTS + PRESSURE_POINTS * progress);
        }
        const doublings = Math.min(-hoursLeft / DOUBLING_HOURS, MAX_DOUBLINGS);
        return fixed(DEADLINE_POINTS + PRESSURE_POINTS * 2 ** doublings);
    }
}
