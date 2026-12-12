// Shared data and component contracts. These JSDoc types are for editors only.
/**
 * @typedef {{id: string, labels: string[], finishBy: Date|null}} Card
 * @typedef {{id: string, cards: Card[]}} Group
 * @typedef {{min: number, max: number}} Estimate
 * @typedef {number|Estimate|null} Level
 * @typedef {{mental: Level, physical: Level}} Energy
 * @typedef {object} Factors
 * @property {Level} importance
 * @property {Level} difficulty
 * @property {Energy|null} energy
 * @property {Estimate|null} hours
 * @property {Level} steps
 * @typedef {{id: string, scoreRange: Estimate}} Assessment
 * @typedef {{groupId: string, cardIds: string[]}} Order
 * @typedef {'applied'|'unchanged'|'viewChanged'} Outcome
 *
 * @typedef {(records: MutationRecord[]) => boolean} ChangeFilter
 * @typedef {(notify: () => void) => () => void} Subscribe
 * @typedef {{watch: (refresh: (now: Date) => number, subscribe: Subscribe) => () => void}} RefreshSource
 * @typedef {{getGroups: (now?: Date) => Group[], watchChanges: Subscribe, hasChanges: ChangeFilter}} TodoistView
 * @typedef {{parse: (labels: string[]) => Factors}} LabelReader
 * @typedef {{nextRefreshAt: number, evaluate: (card: Card, factors: Factors, now?: Date) => Assessment}} PriorityPolicy
 * @typedef {{rank: (group: Group, assessments: Assessment[], now?: Date) => Order}} TaskRanker
 * @typedef {{applyOrder: (original: Group, next: Order) => Outcome}} BoardDisplay
 */
export {};
