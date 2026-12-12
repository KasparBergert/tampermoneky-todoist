/** @import * as Contracts from '../interfaces.js' */

/** @implements {Contracts.BoardDisplay} */
export class BoardDisplay {
    #keys = new WeakMap();
    #snapshots = new Map();
    #styles = new Map();
    #nextKey = 0;

    beginRead() {
        this.#snapshots.clear();
    }

    // Snapshot every child, including non-task rows.
    // Return the group ID and original children for the board reader.
    capture(parent) {
        const id = this.keyOf(parent);
        const children = [...parent.children];
        this.#snapshots.set(id, { parent, children });
        return { id, children };
    }

    // Discard orders for groups that disappeared or became unsupported.
    // Their original layout takes effect again.
    endRead() {
        for (const id of this.#styles.keys()) {
            if (!this.#snapshots.has(id)) this.#clearOrder(id);
        }
    }

    applyOrder(original, next) {
        const id = original.id;
        const snapshot = this.#snapshots.get(id);
        if (!snapshot || next.groupId !== id) return "viewChanged";
        if (!this.#isCurrent(snapshot)) return "viewChanged";
        const previous = this.#styles.get(id);
        const same = original.cards.every(
            (card, i) => card.id === next.cardIds[i],
        );
        if (same) {
            this.#clearOrder(id);
            return previous ? "applied" : "unchanged";
        }
        const css = this.#buildRules(snapshot, original, next);
        const sheet = previous?.sheet ?? document.createElement("style");
        if (sheet.isConnected && sheet.textContent === css) return "unchanged";
        snapshot.parent.setAttribute("data-tm-priority", id);
        sheet.textContent = css;
        if (!sheet.isConnected) document.head.append(sheet);
        this.#styles.set(id, { parent: snapshot.parent, sheet });
        return "applied";
    }

    // Assign an ID without modifying the DOM node.
    // Repeated reads of the same node return the same ID.
    keyOf(node) {
        const existing = this.#keys.get(node);
        if (existing) return existing;
        const key = String(++this.#nextKey);
        this.#keys.set(node, key);
        return key;
    }

    #isCurrent({ parent, children }) {
        if (!parent.isConnected || parent.children.length !== children.length)
            return false;
        return children.every((row, i) => row === parent.children[i]);
    }

    // Map ranked cards onto the original task slots.
    // Return CSS that leaves other rows in place and preserves React's nodes.
    #buildRules(snapshot, original, next) {
        const selector = `[data-tm-priority="${original.id}"]`;
        const rules = [
            `${selector} { display:flex !important; flex-direction:column !important; }`,
        ];
        const positions = new Map();
        for (const [index, node] of snapshot.children.entries()) {
            positions.set(this.keyOf(node), index + 1);
        }
        const target = new Map();
        for (const [i, card] of original.cards.entries()) {
            const slot = positions.get(card.id);
            if (slot !== undefined) target.set(next.cardIds[i], slot);
        }
        for (const [key, index] of positions) {
            const place = target.get(key) ?? index;
            rules.push(
                `${selector} > :nth-child(${index}) { order:${place} !important; }`,
            );
        }
        return rules.join("\n");
    }

    #clearOrder(id) {
        const previous = this.#styles.get(id);
        if (!previous) return;
        previous.sheet.remove();
        previous.parent.removeAttribute("data-tm-priority");
        this.#styles.delete(id);
    }
}
