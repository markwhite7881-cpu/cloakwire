import { useRef, type RefObject } from "react";
import { watchRecentFlight } from "./recentFlight";
import { useMotionLayoutEffect, animateAtlas, decoration, inView, motionAllowed } from "./motion";

export function usePageMotion(main: RefObject<HTMLElement>, page: string, index: number, direction?: "previous" | "next") {
  const positions = useRef(new Map<string,number>());
  const previous = useRef({ page, index });
  useMotionLayoutEffect(() => {
    const area = main.current;
    const panel = area?.querySelector<HTMLElement>("[data-atlas-page]");
    if (!area || !panel) return;
    const changed = previous.current.page !== page;
    const backwards = direction ? direction === "previous" : previous.current.index > index;
    previous.current = { page, index };
    const animations: Animation[] = [];
    area.scrollTop = positions.current.get(page) ?? 0;
    const onScroll = () => {
      positions.current.set(page, area.scrollTop);
      panel.toggleAttribute("data-compact-title", area.scrollTop > 60);
    };
    onScroll();
    area.addEventListener("scroll", onScroll, { passive: true });
    if (changed && motionAllowed()) {
      const shift = backwards ? -10 : 10;
      const enter = animateAtlas(panel, [{ opacity:.84, transform:"translateX("+shift+"px)" }, { opacity:1, transform:"none" }]);
      if (enter) animations.push(enter);
      const groups = panel.querySelectorAll<HTMLElement>(".atlas-section, .atlas-panel, .atlas-policy, .atlas-recent, .atlas-disclosure");
      let count = 0;
      for (const group of groups) {
        if (!inView(group.getBoundingClientRect())) continue;
        const anim = animateAtlas(group, [{opacity:.82, translate:"0 3px"}, {opacity:1, translate:"0 0"}], 140, count*12);
        if (anim) animations.push(anim);
        if (++count === 4) break;
      }
    }
    const stopFlight = page === "home" ? watchRecentFlight(panel) : undefined;
    let pendingFrame = 0;
    let indicator: Animation | undefined;
    const onChoice = (event: MouseEvent) => {
      const next = (event.target as Element).closest<HTMLButtonElement>(".atlas-mode-selector > button");
      const current = next?.parentElement?.querySelector("button[aria-pressed=true]");
      if (!next || !current || next === current || next.disabled || !motionAllowed()) return;
      const from = current.getBoundingClientRect();
      cancelAnimationFrame(pendingFrame);
      pendingFrame = requestAnimationFrame(() => {
        if (!next.isConnected || next.getAttribute("aria-pressed") !== "true") return;
        indicator?.cancel();
        const to = next.getBoundingClientRect();
        const layer = decoration(to,"atlas-choice-travel");
        indicator = animateAtlas(layer, [
          {transform:"translate("+(from.x-to.x)+"px,"+(from.y-to.y)+"px)",opacity:.8},
          {transform:"none",opacity:0}
        ], 170, 0, () => layer.remove());
      });
    };
    panel.addEventListener("click", onChoice, true);
    return () => {
      stopFlight?.();
      area.removeEventListener("scroll", onScroll);
      panel.removeEventListener("click", onChoice, true);
      cancelAnimationFrame(pendingFrame);
      indicator?.cancel();
      animations.forEach(animation => animation.cancel());
    };
  }, [main, page, index, direction]);
}
