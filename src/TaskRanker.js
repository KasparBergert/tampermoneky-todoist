/** @import * as Contracts from './interfaces.js' */

/**
 * @implements {Contracts.TaskRanker}
 */
export class TaskRanker {
    rank(group, assessments) {
        const scores = new Map(
            assessments.map((item) => [item.id, item.score]),
        );
        const cardIds = group.cards.map((card) => card.id);
        const ranked = [];
        const slots = [];
        for (const [index, id] of cardIds.entries()) {
            const score = scores.get(id);
            if (score == null) continue;
            slots.push(index);
            ranked.push({ id, score });
        }
        // Stable sort preserves the original display order for equal scores.
        ranked.sort((a, b) => b.score - a.score);
        for (const [index, slot] of slots.entries()) {
            cardIds[slot] = ranked[index].id;
        }
        return { groupId: group.id, cardIds };
    }
}
