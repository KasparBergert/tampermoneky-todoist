/** @import * as Contracts from './interfaces.js' */

/**
 * @implements {Contracts.RefreshSource}
 */
export class RefreshSource {
    watch(refresh) {
        let pending;
        let cycle = 0;
        function run(trigger) {
            pending = undefined;
            if (document.hidden) {
                console.info(
                    "[Todoist priority] 1/6 Refresh paused while tab is hidden",
                );
                return;
            }
            const title = `[Todoist priority] 1/6 Refresh #${++cycle} · ${trigger}`;
            if (cycle === 1) console.group(title);
            else console.groupCollapsed(title);
            try {
                refresh();
            } catch (error) {
                console.error("[Todoist priority] Refresh failed", error);
            } finally {
                console.groupEnd();
            }
        }
        function schedule(trigger) {
            if (pending === undefined)
                pending = window.setTimeout(() => run(trigger), 100);
        }
        // Our stylesheet lives in the head and our marker is outside this filter.
        const observer = new MutationObserver(() => schedule("page changed"));
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributeFilter: [
                "datetime",
                "title",
                "aria-label",
                "data-due-date",
                "data-due-datetime",
                "data-deadline",
                "data-label-name",
                "hidden",
                "aria-hidden",
                "aria-level",
                "data-item-index",
                "data-item-indent",
            ],
        });
        const timer = window.setInterval(
            () => schedule("minute timer"),
            60_000,
        );
        const visibilityChanged = () => schedule("tab visibility changed");
        document.addEventListener("visibilitychange", visibilityChanged);
        run("startup");
        return () => {
            observer.disconnect();
            window.clearTimeout(pending);
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", visibilityChanged);
        };
    }
}
