import type { Status, StatusReport } from "./types";
import type { SessionIdentity } from "./connectionHealth";

/**
 * Preserve a pending settings-change flag once it has been raised while the
 * managed process was running. Stopped edits do not create the flag.
 */
export function nextReconnectRequired(
  reconnectRequired: boolean,
  isRunning: boolean,
): boolean {
  return reconnectRequired || isRunning;
}

export function shouldReconnectAfterProfileSelection(status: Status): boolean {
  return status === "running";
}

export function shouldShowReconnectNotice({
  reconnectInProgress,
  reconnectRequired,
  reconnectFailed,
  status,
}: {
  reconnectInProgress: boolean;
  reconnectRequired: boolean;
  reconnectFailed: boolean;
  status: Status;
}): boolean {
  return (
    reconnectInProgress ||
    (reconnectRequired && status === "running") ||
    (reconnectFailed && (status === "stopped" || status === "crashed"))
  );
}

/** Bind a managed start to the observed connection even while diagnostics
 * are unavailable. A later run must never be replaced by a stale click. */
export function managedStartGuard(status: StatusReport, session?: SessionIdentity | null) {
  if (status.status !== "running" || !status.run_id) return { expectedIdle: true };
  return {
    expectedRunId: status.run_id,
    expectedSession: session?.run_id === status.run_id ? session : undefined,
  };
}
