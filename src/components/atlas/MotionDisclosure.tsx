import { useRef, type ReactNode } from "react";
import { useMotionLayoutEffect, animateAtlas, motionAllowed } from "./motion";

// The React content follows open immediately. Only its surrounding space
// continues to collapse, so a retiring control cannot keep focus or run effects.
export function MotionDisclosure({ open, children }: { open:boolean; children:ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const previous = useRef(open);
  const lastHeight = useRef(0);
  const flight = useRef<Animation>();
  useMotionLayoutEffect(() => {
    const outer = box.current!, inner = body.current!;
    const current = open ? inner.getBoundingClientRect().height : 0;
    if (previous.current !== open) {
      const from = flight.current?.playState === "running" ? outer.getBoundingClientRect().height : lastHeight.current;
      flight.current?.cancel();
      if (from !== current && motionAllowed()) {
        flight.current = animateAtlas(outer, [{height:from+"px"},{height:current+"px"}], 170);
      }
    }
    previous.current = open;
    lastHeight.current = current;
    if (!open || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => { lastHeight.current = inner.getBoundingClientRect().height; });
    observer.observe(inner);
    return () => observer.disconnect();
  }, [open]);
  useMotionLayoutEffect(() => () => flight.current?.cancel(), []);
  return <div ref={box} className="atlas-disclosure-motion"><div ref={body}>{open && children}</div></div>;
}
