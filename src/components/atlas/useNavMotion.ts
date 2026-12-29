import { useRef } from "react";
import { animateAtlas, motionAllowed, useMotionLayoutEffect } from "./motion";

// Only the highlight moves. The controls, focus ring and hit targets stay put.
export function useNavMotion(active: string) {
  const rail = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLElement | null>(null);
  useMotionLayoutEffect(() => {
    const surface = rail.current?.querySelector<HTMLElement>(".atlas-nav-surface");
    const previous = last.current;
    const button = surface?.parentElement;
    last.current = button ?? null;
    if (!surface || !button || !previous?.isConnected || previous === button || !motionAllowed()) return;
    const from = previous.getBoundingClientRect();
    const to = button.getBoundingClientRect();
    if (!to.width || !to.height || !from.width || !from.height) return;
    const dx = from.x - to.x + (from.width - to.width) / 2;
    const dy = from.y - to.y + (from.height - to.height) / 2;
    const slide = animateAtlas(surface, [
      { transform: `translate(${dx}px,${dy}px) scale(${from.width / to.width},${from.height / to.height})` },
      { transform: "none" },
    ], 220);
    const icon = button.querySelector("svg");
    const pop = icon && animateAtlas(icon, [{ scale: .88 }, { scale: 1.09, offset: .65 }, { scale: 1 }], 200);
    return () => { slide?.cancel(); pop?.cancel(); };
  }, [active]);
  return rail;
}
