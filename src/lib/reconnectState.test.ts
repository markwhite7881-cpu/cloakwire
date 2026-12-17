import { describe, expect, it } from "vitest";
import {
  managedStartGuard,
  nextReconnectRequired,
  shouldReconnectAfterProfileSelection,
  shouldShowReconnectNotice,
} from "./reconnectState";

describe("shouldReconnectAfterProfileSelection", () => {
  it("reconnects a running VPN after selecting a ready subscription profile", () => {
    expect(shouldReconnectAfterProfileSelection("running")).toBe(true);
  });

  it("does not reconnect while the VPN is stopped", () => {
    expect(shouldReconnectAfterProfileSelection("stopped")).toBe(false);
  });
});

describe("nextReconnectRequired", () => {
  it("does not mark stopped settings edits as pending", () => {
    expect(nextReconnectRequired(false, false)).toBe(false);
  });

  it("does not clear an existing pending flag while stopped", () => {
    expect(nextReconnectRequired(true, false)).toBe(true);
  });

  it("marks the first running settings edit as pending", () => {
    expect(nextReconnectRequired(false, true)).toBe(true);
  });

  it("keeps running settings edits pending", () => {
    expect(nextReconnectRequired(true, true)).toBe(true);
  });
});

describe("shouldShowReconnectNotice", () => {
  it("keeps one notice visible after multiple generic edits while running", () => {
    const pendingAfterFirstEdit = nextReconnectRequired(false, true);
    const pendingAfterSecondEdit = nextReconnectRequired(pendingAfterFirstEdit, true);

    expect(shouldShowReconnectNotice({
      reconnectInProgress: false,
      reconnectRequired: pendingAfterSecondEdit,
      reconnectFailed: false,
      status: "running",
    })).toBe(true);
  });

  it("keeps the notice hidden during initial hydration and tab-only navigation", () => {
    expect(shouldShowReconnectNotice({
      reconnectInProgress: false,
      reconnectRequired: false,
      reconnectFailed: false,
      status: "running",
    })).toBe(false);
  });

  it("hides a resolved running notice after a successful reconnect", () => {
    expect(shouldShowReconnectNotice({
      reconnectInProgress: false,
      reconnectRequired: false,
      reconnectFailed: false,
      status: "running",
    })).toBe(false);
  });

  it("keeps retry visible after a failed reconnect stops the server", () => {
    expect(shouldShowReconnectNotice({
      reconnectInProgress: false,
      reconnectRequired: true,
      reconnectFailed: true,
      status: "stopped",
    })).toBe(true);
  });

  it("keeps retry visible after a failed reconnect crashes the server", () => {
    expect(shouldShowReconnectNotice({
      reconnectInProgress: false,
      reconnectRequired: true,
      reconnectFailed: true,
      status: "crashed",
    })).toBe(true);
  });

  it("keeps ordinary stopped-state edits silent", () => {
    expect(shouldShowReconnectNotice({
      reconnectInProgress: false,
      reconnectRequired: nextReconnectRequired(false, false),
      reconnectFailed: false,
      status: "stopped",
    })).toBe(false);
  });

  it.each(["starting", "stopping"] as const)(
    "keeps the notice visible while reconnect work is in progress (%s)",
    (status) => {
      expect(shouldShowReconnectNotice({
        reconnectInProgress: true,
        reconnectRequired: false,
        reconnectFailed: false,
        status,
      })).toBe(true);
    },
  );
});

describe("managedStartGuard", () => {
  const running = {
    status: "running" as const, run_id: "7", pid: 123, uptime_secs: 1,
    last_exit_code: null, last_error: null,
  };
  const session = {
    run_id: "7", profile_ref: {kind: "manual" as const, id: "first"},
    network_generation: "net", profile_revision: "rev", effective_outbound_revision: null,
  };

  it("requests a replacement only for the observed session", () => {
    expect(managedStartGuard(running, session)).toEqual({expectedRunId: "7", expectedSession: session});
  });

  it("guards by run when diagnostics are missing or stale", () => {
    expect(managedStartGuard(running)).toEqual({expectedRunId: "7"});
    expect(managedStartGuard(running, {...session, run_id: "6"})).toEqual({expectedRunId: "7"});
  });

  it("requires idle on first launch even with lingering diagnostics", () => {
    expect(managedStartGuard({...running, status: "stopped", run_id: null}, session)).toEqual({expectedIdle: true});
  });
});
