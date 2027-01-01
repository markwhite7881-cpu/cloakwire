import {profilePreparation} from "@/lib/profilePreparations";
import type {ProfileSource,ProfileEvidence} from "@/lib/profileEvidence";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { humanError, isProfileCheckCancelled } from "@/lib/profileCheck";
import {
  onVpnStatus,
  vpnPrepare,
  vpnBeginPreparation,
  vpnCancelPreparation,
  vpnStart,
  vpnStatus,
  vpnStop,
  type VpnState,
  type VpnStatus,
} from "@/lib/vpn";
import type { GeneratorSettings, Outbound } from "@/lib/types";
import { isSupported, profileLabel } from "@/lib/outbound";
import type { MobileEngine } from "@/mobile/lib/settings";

const inTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface VpnConnection {
  startupSample?: VpnStatus["startup_sample"];
  startupIssue?: VpnStatus["startup_issue"];
  dismissStartupIssue?: () => void;
  source?:ProfileSource|null;
  runId?:string|null;
  profileCheck?:ProfileEvidence|null;
  errorSource?:ProfileSource|null;
  errorContext?:string|null;
  /** Last known VPN state (drives the button + status dot). */
  state: VpnState;
  /** Error/info message from the service (state === "error"). */
  message: string | null;
  /** Epoch ms when the current state began (for uptime). */
  since: number | null;
  /**
   * Active engine name reported by the Kotlin service. Empty when
   * no session is running or before the first status read.
   */
  engine: VpnStatus["engine"];
  /** False until the initial `vpnStatus()` call resolves. */
  ready: boolean;
  /** True while a connect/disconnect action is in flight. */
  busy: boolean;
  /** Human-readable failure of the last action, if any. */
  error: string | null;
  /** A Stop cancelled validation; this is not a failed connection attempt. */
  cancelled?: boolean;
  /** Last accepted connection name; never derived from a failed candidate. */
  profileName?: string | null;
  /** Surface a failed ready-profile lookup without replacing the running VPN. */
  reportError: (error: unknown, source?:ProfileSource|null, context?:string) => void;
  clearError: () => void;
  /**
   * Start the VPN. Pass `override` to feed a pre-built engine config
   * straight into the Kotlin service — used by the bundle child picker
   * where each child carries its own engine.
   *
   * `name` is the user-facing label of the picked server (or bundle
   * child) — propagated through to the Kotlin service so the Quick
   * Settings tile can show "Germany #1" instead of a generic outbound
   * tag. Optional.
   */
  connect: (override?: BundleChildOverride, name?: string, request?:ConnectRequest) => Promise<void>;
  disconnect: () => Promise<void>;
}

export interface ConnectRequest { preparationId?:string; source:ProfileSource|null;profiles?:Outbound[];settings?:GeneratorSettings;expectedRunId?:string;onAccepted?:()=>void }

/** Engine configuration of a bundle subscription's active child. */
export interface BundleChildOverride {
  /** Engine declared by the provider child. */
  engine: MobileEngine;
  /** Full engine config as a JSON string, passed to the Kotlin
   *  service verbatim. */
  config: string;
  /** User-facing label of the child (shown in the Quick Settings
   *  tile). Optional — falls back to a config-derived tag if absent. */
  name?: string;
}

/**
 * Mobile connect flow — mirrors the desktop engine selection while the
 * Kotlin VpnService owns each engine's Android lifecycle:
 *
 *   1. vpnPrepare() — request Android VPN permission when needed.
 *   2. Use the ready bundle child's config, or generate a sing-box config
 *      for manual/share-link profiles.
 *   3. vpnStart() — start the selected engine and establish its TUN path.
 *
 * Disconnect stops whichever engine is active.
 */
export function useVpnConnection(
  profiles: Outbound[],
  settings: GeneratorSettings,
): VpnConnection {
  const [status, setStatus] = useState<VpnStatus>({
    state: "stopped",
    message: null,
    since: null,
    engine: "",
  });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [errorContext,setErrorContext]=useState<string|null>(null);
  const [errorSource,setErrorSource]=useState<ProfileSource|null>(null);
  const [dismissedCheck,setDismissedCheck]=useState<number|null>(null);
  const [dismissedRun, setDismissedRun] = useState<string | null>(null);
  const statusRef=useRef(status);statusRef.current=status;
  const [profileName, setProfileName] = useState<string | null>(null);
  const reportError = useCallback((cause: unknown,source?:ProfileSource|null,context?:string) => {
    setErrorSource(source??null);setErrorContext(context??null);
    const wasCancelled = isProfileCheckCancelled(cause);
    setCancelled(wasCancelled);
    setError(wasCancelled ? null : humanError(cause));
  }, []);
  const clearError = useCallback(() => {
    setDismissedCheck(statusRef.current.profile_check?.checked_at??null);
    setError(null);
    setCancelled(false);
    // A previous service error must not keep a dismissed card mounted while
    // a retry validates. The same error code can then create a fresh card.
    setStatus((previous) => previous.state === "error" && previous.message
      ? { ...previous, message: null }
      : previous);
  }, []);
  // Latest profiles/settings for the async connect closure.
  const profilesRef = useRef(profiles);
  const settingsRef = useRef(settings);
  useEffect(() => {
    profilesRef.current = profiles;
    settingsRef.current = settings;
  }, [profiles, settings]);

  // Initial status (survives activity recreation — the service keeps
  // running when the WebView is torn down) + live subscription.
  useEffect(() => {
    if (!inTauri) {
      setReady(true);
      return;
    }
    let cancelled = false;
    let listener: { unregister: () => Promise<void> } | null = null;
    (async () => {
      try {
        const s = await vpnStatus();
        if (!cancelled) setStatus(s);
      } catch (e) {
        if (!cancelled) reportError(e);
      } finally {
        if (!cancelled) setReady(true);
      }
      try {
        const l = await onVpnStatus((s) => {
          setStatus(s);
          if (s.state === "error") setError(null);
          if (s.state === "stopped" || s.state === "error") setProfileName(null);
        });
        if (cancelled) {
          void l.unregister();
        } else {
          listener = l;
        }
      } catch (e) {
        if (!cancelled) reportError(e);
      }
    })();
    return () => {
      cancelled = true;
      if (listener) void listener.unregister();
    };
  }, []);

  const connect = useCallback(async (override?: BundleChildOverride, name?: string, request?:ConnectRequest) => {
    const assertCurrent=profilePreparation();
    const expectedRunId=request?.expectedRunId??statusRef.current.run_id??"stopped";
    let preparationId=request?.preparationId;
    let handedOff=false;
    setErrorContext(expectedRunId);
    const attemptProfiles=request?.profiles??profilesRef.current;
    const attemptSettings=request?.settings??settingsRef.current;
    const source=request?.source??null;
    setErrorSource(source);
    clearError();
    // Browser preview (?mobile=1 outside Tauri): fake the state so
    // the UI is demoable.
    if (!inTauri) {
      setBusy(true);
      setStatus({ state: "starting", message: null, since: Date.now(), engine: "sing-box" });
      await new Promise((r) => setTimeout(r, 600));
      setStatus({ state: "running", message: null, since: Date.now(), engine: "sing-box" });
      setProfileName(name || override?.name || null);
      request?.onAccepted?.();
      setBusy(false);
      return;
    }
    // Bundle children come with a pre-built engine config — pass it
    // through verbatim. Share-link paths still need at least one
    // profile to pick from.
    if (!override && attemptProfiles.length === 0) {
      setError("Add a server first (Servers tab).");
      if(preparationId)await vpnCancelPreparation(preparationId).catch(()=>{});
      return;
    }
    setBusy(true);
    try {
      // 1. VPN permission (Android shows the system dialog on the
      //    first call; resolves prepared=false when declined).
      preparationId??=(await vpnBeginPreparation()).request;
      assertCurrent();
      const { prepared } = await vpnPrepare();
      if (!prepared) {
        setError("VPN permission required.");
        return;
      }
      // 2. Payload. Two paths:
      //    a) Bundle child: the provider config verbatim (Rust already
      //       spliced the protected dialer into it).
      //    b) Share-link / manual: Rust builds the sing-box config
      //       from the selected Outbound[] and generator settings.
      let config: string;
      let engine: MobileEngine;
      if (override) {
        engine = override.engine;
        config = override.config;
      } else {
        // Match desktop behavior: manual and share-link profiles run
        // through sing-box. Ready bundle children carry their own engine.
        engine = "singbox";
        config = JSON.stringify(
          await api.generateConfig(attemptProfiles, attemptSettings),
        );
      }
      // 3. Per-app routing (Android only): include/exclude package
      //    lists from the Routing screen.
      const routing = attemptSettings.routing ?? {};
      const appsMode =
        routing.tun_app_mode === "include" || routing.tun_app_mode === "exclude"
          ? routing.tun_app_mode
          : "exclude";
      const apps =
        routing.tun_app_mode === "all" ? [] : (routing.tun_app_list ?? []);
      // 4. User-facing label of the picked server. For bundle
      //    children the override carries it. For the share-link
      //    path the caller can pass it explicitly, otherwise we
      //    fall back to the first supported profile's label
      //    (the same one the Home headline would show).
      const resolvedName =
        name?.trim() ||
        override?.name?.trim() ||
        (() => {
          const supported = attemptProfiles.find(isSupported);
          return supported ? profileLabel(supported) : "";
        })();
      // 5. Hand off to the VpnService.
      assertCurrent();
      await vpnStart(config, {
        preparationId,
        engine,
        source,
        expectedRunId,
        apps,
        appsMode,
        name: resolvedName,
        killSwitch: attemptSettings.kill_switch,
        blockIpv6: attemptSettings.block_ipv6,
      });
      handedOff=true;
      request?.onAccepted?.();
      setProfileName(resolvedName || null);
      // No shared Clash API traffic stream on Android; byte counters
      // come from the VpnService notification instead.
    } catch (e) {
      reportError(e,source,expectedRunId);
    } finally {
      // A scoped cancel cannot retire a newer request; successful native handoff owns its cleanup.
      if(preparationId&&!handedOff)await vpnCancelPreparation(preparationId).catch(()=>{});
      setBusy(false);
    }
  }, []);

  const disconnect = useCallback(async () => {
    clearError();
    if (!inTauri) {
      setStatus({ state: "stopped", message: null, since: Date.now(), engine: "" });
      return;
    }
    setBusy(true);
    try {
      await vpnStop();
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    state: status.state,
    startupSample:status.state === "running" && status.run_id ? status.startup_sample : null,
    startupIssue:status.state === "running" && status.run_id !== dismissedRun ? status.startup_issue : null,
    dismissStartupIssue:() => setDismissedRun(status.run_id ?? null),
    message: status.message,
    since: status.since,
    engine: status.engine,
    ready,
    busy,
    error:error??(status.profile_check?.checked_at!==dismissedCheck?status.profile_check?.error??null:null),
    errorContext:error?errorContext:status.profile_check?.error_context??errorContext,
    errorSource:error?errorSource:status.profile_check?.source??errorSource,
    source:status.source,runId:status.run_id,profileCheck:status.profile_check,
    cancelled,
    profileName: status.state === "running" ? status.profile_name || profileName : null,
    reportError,
    clearError,
    connect,
    disconnect,
  };
}
