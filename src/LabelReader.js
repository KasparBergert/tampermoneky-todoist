/** @import * as Contracts from './interfaces.js' */

/**
 * @implements {Contracts.LabelReader}
 */
export class LabelReader {
    parse(labels) {
        const entries = this.#collectValues(labels);
        return {
            importance: this.#rating(this.#single(entries.i)),
            difficulty: this.#rating(this.#single(entries.d)),
            energy: this.#energy(entries.e),
            hours: this.#duration(this.#single(entries.t)),
            steps: this.#level(this.#single(entries.s)),
        };
    }

    #collectValues(labels) {
        const entries = {
            i: new Set(),
            d: new Set(),
            e: new Set(),
            t: new Set(),
            s: new Set(),
        };
        for (const raw of labels) {
            const label = raw.trim().toLowerCase().replace(/^[@%]/, "");
            const match =
                /^([idets])(\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?[hmp]?)$/.exec(
                    label,
                );
            if (!match) continue;
            const [, category, value] = match;
            entries[category].add(value);
        }
        return entries;
    }

    #single(values) {
        if (values.size !== 1) return null;
        return values.values().next().value;
    }

    #energy(values) {
        const mental = new Set();
        const physical = new Set();
        for (const value of values) {
            const match = /^(\d+(?:-\d+)?)([mp])$/.exec(value);
            if (!match) continue;
            const [, amount, type] = match;
            if (type === "m") mental.add(amount);
            if (type === "p") physical.add(amount);
        }
        const energy = {
            mental: this.#rating(this.#single(mental)),
            physical: this.#rating(this.#single(physical)),
        };
        if (energy.mental === null && energy.physical === null) return null;
        return energy;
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

    #level(text, limit = Number.MAX_SAFE_INTEGER) {
        const range = this.#range(text, true);
        if (!range || range.max > limit) return null;
        // A single step count allows uncertainty, an explicit s5-5 is fixed.
        return text.includes("-") ? range : range.min;
    }

    #rating(text) {
        return this.#level(text, 10);
    }

    #duration(text) {
        if (!(text && /[hm]$/.test(text))) return null;
        const range = this.#range(text.slice(0, -1), false);
        if (!range) return null;
        const scale = text.endsWith("m") ? 60 : 1;
        return { min: range.min / scale, max: range.max / scale };
    }
}
