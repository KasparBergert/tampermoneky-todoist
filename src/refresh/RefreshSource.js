/** @import * as Contracts from '../interfaces.js' */
import { currentTime } from "../currentTime.js";

/**
 * @implements {Contracts.RefreshSource}
 */
export class RefreshSource {
    // Run on startup, after change bursts and at the requested time.
    // Return a function that removes the subscription, timers and listeners.
    watch(refresh, subscribe) {
        let pending;
        let timer;
        let cycle = 0;
        function run(trigger) {
            window.clearTimeout(pending);
            window.clearTimeout(timer);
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
                const nextRefreshAt = refresh(currentTime());
                const delay = nextRefreshAt - currentTime().getTime();
                if (Number.isFinite(delay)) {
                    timer = window.setTimeout(
                        () => run("timer"),
                        Math.max(0, Math.min(60_000, delay)),
                    );
                }
            } catch (error) {
                console.error("[Todoist priority] Refresh failed", error);
            } finally {
                console.groupEnd();
            }
        }
        function schedule(trigger) {
            window.clearTimeout(pending);
            pending = window.setTimeout(() => run(trigger), 180);
        }
        // Scrolling only postpones work already queued.
        function onScroll() {
            if (pending !== undefined) schedule("scroll settled");
        }
        const unsubscribe = subscribe(() => schedule("change"));
        window.addEventListener("scroll", onScroll, {
            capture: true,
            passive: true,
        });
        const visibilityChanged = () => schedule("tab visibility changed");
        document.addEventListener("visibilitychange", visibilityChanged);
        run("startup");
        return () => {
            unsubscribe();
            window.clearTimeout(pending);
            window.clearTimeout(timer);
            window.removeEventListener("scroll", onScroll, true);
            document.removeEventListener("visibilitychange", visibilityChanged);
        };
    }
}
