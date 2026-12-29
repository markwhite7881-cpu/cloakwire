import { Clock, Loader2, Power } from "lucide-react";
import { Button } from "@/components/Button";
import { useI18n } from "@/lib/i18n";

interface Props {
  running: boolean;
  transition: boolean;
  disabled: boolean;
  duration?: string | null;
  onToggle: () => void;
}

export function ConnectionControl({ running, transition, disabled, duration, onToggle }: Props) {
  const { t } = useI18n();
  const label = t(running ? "common.disconnect" : "common.connect");
  const alternate = t(running ? "common.connect" : "common.disconnect");
  return (
    <div className="atlas-connection-controls">
      <Button type="button" className="atlas-power" aria-label={label} data-running={running} aria-busy={transition} disabled={disabled} onClick={onToggle}>
        {transition ? <Loader2 size={17} aria-hidden="true" className="animate-spin" /> : <Power size={17} aria-hidden="true" />}
        <span className="atlas-power-label" aria-hidden="true" data-alternate={alternate}><span key={label}>{label}</span></span>
      </Button>
      {running && duration && <span className="atlas-session-time" title={t("home.sessionTime")}>
        <Clock size={13} aria-hidden="true" />{duration}
      </span>}
    </div>
  );
}
