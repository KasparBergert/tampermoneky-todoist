/** @import * as Contracts from './interfaces.js' */

/**
 * @implements {Contracts.LabelReader}
 */
export class LabelReader {
    parse(labels) {
        const entries = this.#collectValues(labels);
        return {
            importance: this.#rating(entries.get('i')),
            difficulty: this.#rating(entries.get('d')),
            mental: this.#rating(entries.get('m')),
            physical: this.#rating(entries.get('p')),
            hours: this.#duration(entries.get('t')),
            steps: this.#range(entries.get('s'), true)
        };
    }

    #collectValues(labels) {
        const entries = new Map();
        for (const raw of labels) {
            const token = raw.trim().toLowerCase().replace(/^[@%]/, '');
            // Normalize e7m and e2-5p to the same fields as legacy m7 and p2-5.
            const label = token.replace(/^e(\d+(?:-\d+)?)([mp])$/, '$2$1');
            const match = /^([idmpts])(\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?[hm]?)$/.exec(label);
            if (!match) continue;
            const [, key, text] = match;
            // Two different values for a field make it unknown.
            if (entries.has(key) && entries.get(key) !== text) {
                entries.set(key, undefined);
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
        const scale = text.endsWith('m') ? 60 : 1;
        return { min: range.min / scale, max: range.max / scale };
    }
}
