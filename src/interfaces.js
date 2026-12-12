// Shared data and component contracts. These JSDoc types are for editors only.
/**
 * @typedef {{id: string, labels: string[], finishBy: Date|null}} Card
 * @typedef {{id: string, cards: Card[]}} Group
 * @typedef {{min: number, max: number}} Estimate
 * @typedef {{mental: number|null, physical: number|null}} Energy
 * @typedef {object} Factors
 * @property {number|null} importance
 * @property {number|null} difficulty
 * @property {Energy|null} energy
 * @property {Estimate|null} hours
 * @property {Estimate|null} steps
 * @typedef {{id: string, score: number|null}} Assessment
 * @typedef {{groupId: string, cardIds: string[]}} Order
 * @typedef {'applied'|'unchanged'|'viewChanged'} Outcome
 *
 * @typedef {{watch: (refresh: () => void) => () => void}} RefreshSource
 * @typedef {{getGroups: () => Group[]}} TodoistView
 * @typedef {{parse: (labels: string[]) => Factors}} LabelReader
 * @typedef {{evaluate: (card: Card, factors: Factors, now: Date) => Assessment}} PriorityPolicy
 * @typedef {{rank: (group: Group, assessments: Assessment[]) => Order}} TaskRanker
 * @typedef {{applyOrder: (original: Group, next: Order) => Outcome}} BoardDisplay
 */
export {};
