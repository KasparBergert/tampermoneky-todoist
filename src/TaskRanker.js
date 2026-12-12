/** @import * as Contracts from './interfaces.js' */
import { currentTime } from "./currentTime.js";

function midpoint(range) {
    return (range.min + range.max) / 2;
}

/** @implements {Contracts.TaskRanker} */
export class TaskRanker {
    rank(group, assessments, now = currentTime()) {
        const ranges = new Map(
            assessments.map((item) => [item.id, item.scoreRange]),
        );
        const cards = [...group.cards];
        cards.sort((a, b) => {
            // Earlier missed deadlines take precedence over every score.
            const first = this.#missedDeadline(a, now);
            const second = this.#missedDeadline(b, now);
            if (first !== second) return first - second;

            return midpoint(ranges.get(b.id)) - midpoint(ranges.get(a.id));
        });
        return { groupId: group.id, cardIds: cards.map((card) => card.id) };
    }

    #missedDeadline(card, now) {
        if (!card.finishBy || card.finishBy > now) return Infinity;
        return card.finishBy.getTime();
    }
}
