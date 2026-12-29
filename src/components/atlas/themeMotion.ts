import { motionAllowed } from "./motion";

type Transition = { skipTransition():void; finished:Promise<void>; updateCallbackDone:Promise<void> };
let pending: { transition: Transition; draw: () => void } | undefined;
let sequence=0;
let releaseTimer: number | undefined;

export function changePalette(trigger: HTMLElement, radial: boolean, paint: () => void) {
  // A subsequent accent change must preserve a theme whose snapshot is pending.
  if (!radial) pending?.draw();
  const ticket=++sequence;
  pending?.transition.skipTransition();
  pending=undefined;
  clearTimeout(releaseTimer);
  const root=document.documentElement;
  root.removeAttribute("data-atlas-palette");
  if (!motionAllowed()) { paint(); return; }
  const doc=document as Document & { startViewTransition?: (draw:()=>void)=>Transition };
  if (radial && doc.startViewTransition && CSS.supports("selector(::view-transition-new(root))")) {
    const rect=trigger.getBoundingClientRect();
    const x=rect.x+rect.width/2, y=rect.y+rect.height/2;
    root.style.setProperty("--atlas-theme-x", x+"px");
    root.style.setProperty("--atlas-theme-y", y+"px");
    root.style.setProperty("--atlas-theme-radius",Math.ceil(Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y)))+"px");
    root.dataset.atlasPalette="radial";
    const preference=matchMedia("(prefers-reduced-motion: reduce)");
    let painted=false;
    const draw=()=>{
      if (ticket===sequence && !painted) { painted=true; paint(); }
    };
    const transition=doc.startViewTransition(draw);
    pending={transition,draw};
    const stop=()=>{ if (document.hidden || preference.matches) transition.skipTransition(); };
    document.addEventListener("visibilitychange",stop);
    preference.addEventListener("change",stop);
    const clear=()=>{
      document.removeEventListener("visibilitychange",stop);
      preference.removeEventListener("change",stop);
      if (ticket===sequence) { pending=undefined; root.removeAttribute("data-atlas-palette"); }
    };
    transition.finished.then(clear,clear);
    return;
  }
  root.dataset.atlasPalette="fade";
  paint();
  releaseTimer=window.setTimeout(()=>root.removeAttribute("data-atlas-palette"),200);
}
