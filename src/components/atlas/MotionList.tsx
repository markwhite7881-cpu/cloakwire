import { createElement, useRef, type HTMLAttributes } from "react";
import { useMotionLayoutEffect, animateAtlas, decoration, inView, motionAllowed } from "./motion";

// Observe structural changes only. React's existing profile keys retain each
// row's DOM identity, including two different profiles with the same name.
export function MotionList({ as = "div", ...props }: HTMLAttributes<HTMLElement> & {as?: "div" | "ul" | "section"}) {
  const list = useRef<HTMLElement>(null);
  useMotionLayoutEffect(() => {
    const root = list.current!;
    const active = new Set<Animation>();
    let boxes = new Map<Element, DOMRect>();
    function measure(move: boolean) {
      for (const animation of active) animation.cancel();
      active.clear();
      const next = new Map<Element,DOMRect>();
      const origin = root.getBoundingClientRect();
      const show = move && motionAllowed() && inView(origin) && boxes.size > 0;
      // Keep large provider refreshes bounded; never schedule a cascade per server.
      if (root.childElementCount <= 120) {
        for (const row of root.children) {
          const box = row.getBoundingClientRect();
          next.set(row,new DOMRect(box.x-origin.x, box.y-origin.y,box.width,box.height));
        }
      }
      function play(node: Element, frames: Keyframe[], done?: () => void) {
        let a: Animation | undefined;
        a = animateAtlas(node,frames,170,0,() => { if (a) active.delete(a); done?.(); });
        if (a) active.add(a);
      }
      if (show && next.size <= 120 && Math.abs(next.size-boxes.size) < 16) {
        for (const [row, box] of next) {
          if (!inView(new DOMRect(box.x+origin.x,box.y+origin.y,box.width,box.height))) continue;
          const old = boxes.get(row);
          if (!old) play(row,[{opacity:.3,translate:"0 4px"},{opacity:1,translate:"0 0"}]);
          else if (old.x !== box.x || old.y !== box.y)
            play(row,[{translate:(old.x-box.x)+"px "+(old.y-box.y)+"px"},{translate:"0 0"}]);
        }
        for (const [row, old] of boxes) {
          if (next.has(row)) continue;
          const rect = new DOMRect(old.x+origin.x,old.y+origin.y,old.width,old.height);
          if (!inView(rect)) continue;
          const layer=decoration(rect,"atlas-row-exit");
          play(layer,[{opacity:.22,scale:"1"},{opacity:0,scale:".98"}],()=>layer.remove());
        }
      }
      boxes = next;
    }
    measure(false);
    const observer = new MutationObserver(() => measure(true));
    observer.observe(root,{childList:true});
    const resize = () => measure(false);
    window.addEventListener("resize",resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize",resize);
      for (const animation of active) animation.cancel();
    };
  }, []);
  return createElement(as,{...props,ref:list});
}
