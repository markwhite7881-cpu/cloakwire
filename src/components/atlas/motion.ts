import { useEffect, useLayoutEffect } from "react";

export const useMotionLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export const settle = "cubic-bezier(.2,.85,.3,1)";
export function motionAllowed() {
  return typeof window !== "undefined" && !document.hidden && typeof Element.prototype.animate === "function"
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function inView(box: DOMRect) {
  return box.width > 0 && box.height > 0 && box.top < innerHeight && box.bottom > 0 && box.left < innerWidth && box.right > 0;
}

// All transient layers finish on cancellation as well as on a normal end.
export function animateAtlas(node: Element, frames: Keyframe[], duration = 180, delay = 0, done?: () => void) {
  if (!motionAllowed()) { done?.(); return; }
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  const animation = node.animate(frames, { duration, delay, easing: settle, fill: "backwards" });
  const stop = () => { if (document.hidden || preference.matches) animation.cancel(); };
  preference.addEventListener("change", stop);
  document.addEventListener("visibilitychange", stop);
  const cleanup = () => {
    preference.removeEventListener("change", stop);
    document.removeEventListener("visibilitychange", stop);
    done?.();
  };
  animation.finished.then(cleanup, cleanup);
  return animation;
}

export function decoration(box: DOMRect, className: string) {
  const layer = document.createElement("div");
  layer.className = "atlas-decoration " + className;
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, { left: box.left+"px", top: box.top+"px", width: box.width+"px", height: box.height+"px" });
  document.body.append(layer);
  return layer;
}
