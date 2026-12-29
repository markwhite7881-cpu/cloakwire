import { animateAtlas, decoration, inView, motionAllowed } from "./motion";

let departing: Animation | undefined;

// Use only the retiring surface for the exit. Import fields can contain credentials.
export function openPanel(panel: HTMLElement, trigger: Element | null, sheet = false) {
  departing?.cancel();
  const rect = panel.getBoundingClientRect();
  const source = trigger?.getBoundingClientRect();
  const fromX = !sheet && source && inView(source) ? (source.x + source.width/2 - rect.x - rect.width/2) * .18 : 0;
  const fromY = sheet ? 24 : source && inView(source) ? (source.y + source.height/2 - rect.y - rect.height/2) * .18 : 8;
  const start = { translate: fromX+"px "+fromY+"px", scale:sheet ? "1" : ".94", opacity:.35 };
  const end = { translate:"0px 0px", scale:"1", opacity:1 };
  const entry = animateAtlas(panel,[start,end],180);
  return () => {
    entry?.cancel();
    if (!motionAllowed()) return;
    const bounds = panel.getBoundingClientRect();
    // React's layout cleanup can run after a portal has already detached.
    const box = bounds.width ? bounds : rect;
    queueMicrotask(() => {
      if (panel.isConnected && (sheet || (panel as HTMLDialogElement).open)) return;
      if (document.querySelector("dialog[open], .atlas-sheet-overlay")) return;
      const ghost = decoration(box,"atlas-panel-exit");
      departing = animateAtlas(ghost,[{...end, opacity:.24},{...start,opacity:0}],120,0,()=>ghost.remove());
    });
  };
}
