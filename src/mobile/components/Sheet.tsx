import { useMotionLayoutEffect } from "@/components/atlas/motion";
import { openPanel } from "@/components/atlas/panelMotion";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/**
 * Bottom-sheet modal: dimmed backdrop + a panel pinned to the
 * bottom edge. Closes on backdrop tap and on the X button.
 * A portal keeps the panel independent of animated page transforms.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const panel = useRef<HTMLDivElement>(null);
  useMotionLayoutEffect(() => {
    if (!open || !panel.current) return;
    const trigger = document.activeElement;
    const exit = openPanel(panel.current, trigger, true);
    panel.current.focus({ preventScroll:true });
    return () => {
      exit();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll:true});
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !panel.current) return;
      const buttons = Array.from(panel.current.querySelectorAll<HTMLElement>(
        'button:enabled, a[href], input:enabled, textarea:enabled, select:enabled, [tabindex="0"]',
      )).filter(el => el.getClientRects().length > 0 && el.tabIndex >= 0);
      const first = buttons[0], last = buttons.at(-1);
      if (!first || !last) return;
      if (e.shiftKey && [panel.current,first].includes(document.activeElement as HTMLElement)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [open, onClose]);

  if (!open) return null;

  // Portal to <body>: a transformed ancestor (tab-enter animations,
  // future transitions) would otherwise turn the fixed overlay into
  // an inline block pinned inside the scrolling content.
  return createPortal(
    <div
      data-mobile-sheet=""
      className="atlas-overlay atlas-sheet-overlay"
    >
      <button
        type="button"
        aria-label={t("common.close")}
        tabIndex={-1}
        onClick={onClose}
        className="atlas-scrim"
      />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="atlas-dialog atlas-sheet"
      >
        <div className="atlas-grip" aria-hidden="true"/>
        <div className="atlas-sheet-head">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.closeSheet")}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-white/5 active:text-foreground transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="atlas-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
