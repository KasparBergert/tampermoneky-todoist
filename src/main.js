import { LabelReader } from "./LabelReader.js";
import { PriorityPolicy } from "./PriorityPolicy.js";
import { RefreshSource } from "./RefreshSource.js";
import { TaskRanker } from "./TaskRanker.js";
import { TodoistBoard } from "./TodoistBoard.js";

function main() {
    console.info("[Todoist priority] Script loaded");
    const source = new RefreshSource();
    const board = new TodoistBoard();
    const reader = new LabelReader();
    const policy = new PriorityPolicy();
    const ranker = new TaskRanker();
    function refresh() {
        const now = new Date();

        for (const group of board.getGroups()) {
            const assessments = [];

            for (const card of group.cards) {
                const factors = reader.parse(card.labels);
                console.info("[Todoist priority] 3/6 Parsed labels", {
                    card: card.id,
                    tokens: card.labels.length,
                    factors,
                });
                const assessment = policy.evaluate(card, factors, now);
                console.info("[Todoist priority] 4/6 Priority", {
                    card: card.id,
                    finishBy: card.finishBy,
                    score:
                        assessment.score ??
                        "Unscored — no valid priority labels",
                });
                assessments.push(assessment);
            }

            const order = ranker.rank(group, assessments);
            console.info("[Todoist priority] 5/6 Ranked cards", {
                group: group.id,
                original: group.cards.map((card) => card.id),
                ranked: order.cardIds,
            });
            const outcome = board.applyOrder(group, order);
            console.info("[Todoist priority] 6/6 Display", {
                group: group.id,
                outcome,
            });

            if (outcome === "viewChanged") return;
        }
    }
    return source.watch(refresh);
}

main();
