import { animateAtlas, decoration, inView, motionAllowed } from "./motion";

export function watchRecentFlight(page: HTMLElement) {
  let stop = () => {};
  function onClick(event: MouseEvent) {
    stop();
    const row = (event.target as Element).closest<HTMLElement>("[data-atlas-choice]");
    if (!row || !row.dataset.atlasChoice || row.getAttribute("aria-pressed") === "true" || !motionAllowed()) return;
    const icon = row.querySelector("img") ?? row.firstElementChild;
    if (!icon) return;
    const iconBox = icon.getBoundingClientRect();
    const source = new DOMRect(iconBox.left,iconBox.top+(iconBox.height-16)/2,16,16);
    if (!inView(source)) return;
    let flight: Animation | undefined;
    let frame = 0;
    const observer = new MutationObserver(schedule);
    const timeout = window.setTimeout(() => observer.disconnect(), 900);
    function schedule() {
      if (!frame) frame=requestAnimationFrame(check);
    }
    function check() {
      frame=0;
      const dest=Array.from(page.querySelectorAll<HTMLElement>(".atlas-recent [aria-pressed=true]"))
        .find(item => item.dataset.atlasChoice === row?.dataset.atlasChoice);
      if (!dest) return;
      observer.disconnect();
      const target = (dest.querySelector("img") ?? dest.firstElementChild)?.getBoundingClientRect();
      if (!target || !inView(target) || Math.hypot(target.x-source.x,target.y-source.y)<4) return;
      const dot = decoration(source,"atlas-flight-icon");
      if (icon instanceof HTMLImageElement) dot.style.backgroundImage="url("+JSON.stringify(icon.src)+")";
      const dx=target.x-source.x, dy=target.y-source.y;
      flight=animateAtlas(dot,[{transform:"none",opacity:.85},
        {transform:"translate("+dx*.5+"px,"+(dy*.5-9)+"px) scale(1.12)",opacity:1},
        {transform:"translate("+dx+"px,"+dy+"px)",opacity:0}],230,0,()=>dot.remove());
    }
    observer.observe(page,{childList:true,subtree:true,attributes:true,attributeFilter:["aria-pressed"]});
    schedule();
    stop=()=>{ observer.disconnect(); clearTimeout(timeout); cancelAnimationFrame(frame); flight?.cancel(); };
  }
  document.addEventListener("click",onClick,true);
  return ()=>{ document.removeEventListener("click",onClick,true); stop(); };
}
