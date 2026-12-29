import { type ReactNode } from "react";
import { useNavMotion } from "./atlas/useNavMotion";

export interface TabDef {
  /** Stable key (used for localStorage and React keys). */
  id: string;
  /** Short label shown in the tab bar. */
  label: string;
  /** Optional badge content (count, status dot, etc.). */
  badge?: ReactNode;
  /** Lucide icon component. */
  icon: React.ComponentType<{ className?: string }>;
  /** Tab body. */
  content: ReactNode;
}

export function TabBar({
  tabs,
  active,
  onChange,
}: {
  tabs: TabDef[];
  active: string;
  onChange: (id: string) => void;
}) {
  const rail = useNavMotion(active);
  return (
    <div role="tablist" className="atlas-nav" ref={rail}>
      {tabs.map((t, index) => {
        const Icon = t.icon;
        const isActive = t.id === active;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onKeyDown={e => {
              if (e.altKey || e.ctrlKey || e.metaKey) return;
              const count = tabs.length;
              const targets: Record<string, number> = {
                Home: 0, End: count - 1,
                ArrowDown: (index + 1) % count, ArrowRight: (index + 1) % count,
                ArrowUp: (index + count - 1) % count, ArrowLeft: (index + count - 1) % count,
              };
              const target = targets[e.key];
              if (typeof target !== "number") return;
              e.preventDefault();
              rail.current?.querySelectorAll("button")[target]?.focus();
              onChange(tabs[target].id);
            }}
            onClick={() => onChange(t.id)}
            className="atlas-nav-item"
          >
            {isActive && <i className="atlas-nav-surface" aria-hidden="true" />}
            <Icon className="atlas-nav-icon" />
            <span className="atlas-nav-label">{t.label}</span>
            {t.badge != null && <span className="atlas-count">{t.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: TabDef[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tabs.find((t) => t.id === active)?.content}
      </div>
    </div>
  );
}
