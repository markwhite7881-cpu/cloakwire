import { ServerCheck } from "@/components/ServerCheck";
import { MotionList } from "@/components/atlas/MotionList";
import { MotionDisclosure } from "@/components/atlas/MotionDisclosure";
import { ServerLatency } from "@/components/ServerLatency";
import { ConnectionControl } from "@/components/atlas/ConnectionControl";
import { sameProfileRef, type ProfileRef } from "@/lib/connectionHealth";
import { Button } from "@/components/Button";
import { AtlasGlobe } from "@/components/atlas/AtlasGlobe";
import { HomeTraffic } from "@/components/SpeedTestTab";
import {RecoveryNotice} from "@/components/RecoverySettings";
import {ProfileHealthBadge} from "@/components/ProfileHealthBadge";
import type {ReactNode} from "react";
import { useEffect, useMemo, useState } from "react";
import {
  Globe,
  ChevronDown,
  Plus,
  Server,
  Shield,
} from "lucide-react";
import { formatDuration } from "@/hooks/useSessionTimer";
import { ServerSearch, useServerMatch } from "@/components/atlas/ServerSearch";
import { FlagIcon, flagLabel } from "@/components/FlagIcon";
import { ConnectionErrorCard } from "@/components/ConnectionErrorCard";
import { useSessionTraffic } from "@/components/SessionTraffic";
import { useServerLatency } from "@/hooks/useServerLatency";
import { api } from "@/lib/api";
import { flagForProfile } from "@/lib/flags";
import { isSupported, profileEndpoint, profileLabel } from "@/lib/outbound";
import { cn } from "@/lib/utils";
import type { ChildProfileSummary, GeneratorSettings, Outbound, Subscription } from "@/lib/types";
import { loadExpandedSubscriptions, saveExpandedSubscriptions } from "@/lib/expandedSubscriptions";
import { recentBundleKey, recentProfileKey, type ServerGroup } from "../lib/serverGrouping";
import { buildHomeServerCatalog } from "../lib/homeServerCatalog";
import type { VpnConnection } from "../useVpnConnection";

import { AddSubscriptionSheet } from "../components/AddSubscriptionSheet";
import { Sheet } from "../components/Sheet";
import { triggerHaptic } from "../lib/haptics";
import { useI18n } from "@/lib/i18n";

const inTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function HomeScreen({
  vpn,errorActions,selectedRef,recent = [],
  profiles,
  groups,
  selectedIndex,
  geoipByIp,
  settings,
  onSelect,
  onOpenServers,
  onOpenRouting,
  activeBundle,
  onConnect,
  subs,
  onSelectBundleChild,
  onAddSub,
  onAddLinks,
}: {
  vpn: VpnConnection;
  recent?: readonly string[];
  errorActions?:ReactNode;
  selectedRef?: ProfileRef | null;
  profiles: Outbound[];
  groups: ServerGroup[];
  selectedIndex: number;
  geoipByIp: Record<string, string>;
  settings: GeneratorSettings;
  onSelect: (index: number) => void;
  onOpenServers: () => void;
  onOpenRouting: () => void;
  /** Subscription summaries */
  subs: Subscription[];
  /** Pin a bundle child as the active target */
  onSelectBundleChild: (input: {
    subscriptionId: string;
    childKey: string;
    engine: "singbox" | "xray";
    childName: string;
  }) => void | Promise<void>;
  /** Active bundle child */
  activeBundle: {
    subscriptionId: string;
    childKey: string;
    engine: "singbox" | "xray";
    childName: string;
  } | null;
  /** Connect handler */
  onConnect: () => Promise<void> | void;
  onAddSub?: (input: { name?: string; url: string }) => Promise<void>;
  onAddLinks?: (outbounds: Outbound[]) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const matchesSearch = useServerMatch(query);
  const [serverPickerOpen, setServerPickerOpen] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);

  const connectionError = vpn.error ?? (vpn.state === "error" ? vpn.message : null);
  const isRunning = vpn.state === "running";
  const isTransition = vpn.state === "starting";
  const traffic = useSessionTraffic();
  const current = traffic.current;

  const latencyState = useServerLatency(profiles);

  const childEndpoints = useMemo(
    () =>
      subs
        .filter((s) => s.kind === "xray_bundle" || s.kind === "singbox_bundle")
        .flatMap((s) =>
          s.children
            .filter((c) => c.endpoint)
            .map((c) => ({
              key: `${s.id}:${c.key}`,
              host: c.endpoint!.host,
              port: c.endpoint!.port,
            })),
        ),
    [subs],
  );

  const [childLatency, setChildLatency] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (childEndpoints.length === 0 || !inTauri) return;
    let cancelled = false;
    const probe = async () => {
      const results = await Promise.allSettled(
        childEndpoints.map((c) =>
          api.pingEndpoint(c.host, c.port, 2000),
        ),
      );
      if (cancelled) return;
      const next = new Map<string, number>();
      results.forEach((r, i) => {
        if (r.status === "fulfilled" && r.value != null) {
          next.set(childEndpoints[i].key, r.value);
        }
      });
      setChildLatency(next);
    };
    void probe();
    const timer = window.setInterval(() => void probe(), 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [childEndpoints]);

  // 1 Hz ticker for uptime counter while connected
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!isRunning) return;
    const t = window.setInterval(() => setTick((v) => v + 1), 1000);
    return () => window.clearInterval(t);
  }, [isRunning]);

  const selected =
    selectedIndex >= 0 && selectedIndex < profiles.length
      ? profiles[selectedIndex]
      : undefined;
  const selectedSupported = selected && isSupported(selected) ? selected : null;
  const flag = selectedSupported
    ? flagForProfile({
        tag: selectedSupported.tag,
        server: selectedSupported.server,
        geoipByIp,
      })
    : null;

  const serverLine = activeBundle
    ? activeBundle.childName
    : selectedSupported ? profileLabel(selectedSupported)
    : profiles.length ? t("servers.autoBestLatency") : t("home.selectServer");

  const connectedName = vpn.profileName?.trim() || (vpn.engine === "xray" ? "Xray" : "sing-box");
  const differentOwner = !!(vpn.source && selectedRef && !sameProfileRef(vpn.source.profile_ref, selectedRef));
  const actualName = vpn.profileName?.trim();
  const showActive = isRunning && (differentOwner || (actualName && actualName !== serverLine));

  const { final_outbound, tun_app_mode, tun_app_list } = settings.routing;
  const route = t(final_outbound === "auto" ? "routing.autoModeTitle" :
    final_outbound === "direct" ? "routing.directModeTitle" : "routing.globalModeTitle");
  const apps = t(tun_app_mode === "include" ? "routing.onlySelectedApps" :
    tun_app_mode === "exclude" && tun_app_list?.length ? "routing.allExceptSelectedApps" : "routing.allApps");
  const routingSummary = route + " · " + apps;
  const serverCatalog = buildHomeServerCatalog(groups, selectedIndex);

  const uptimeSecs =
    isRunning && vpn.since
      ? Math.max(0, Math.floor((Date.now() - vpn.since) / 1000))
      : null;

  type ServerBlock =
    | { type: "manual" | "links"; id: string; label: string; entries: typeof serverCatalog[number]["entries"] }
    | { type: "bundle"; id: string; label: string; children: ChildProfileSummary[] };

  const blocks = useMemo<ServerBlock[]>(() => {
    const result: ServerBlock[] = [];
    for (const group of serverCatalog) {
      if (group.kind === "manual") {
        result.push({ type: "manual", id: group.id, label: t("atlas.customProfiles"), entries: group.entries });
      }
    }
    const groupedBySub = new Map(
      serverCatalog
        .filter((g) => g.kind === "subscription" && g.subscriptionId)
        .map((g) => [g.subscriptionId!, g]),
    );
    for (const sub of subs) {
      if (sub.kind === "xray_bundle" || sub.kind === "singbox_bundle") {
        result.push({
          type: "bundle",
          id: sub.id,
          label: sub.name.trim() || "Subscription",
          children: sub.children,
        });
      } else {
        const group = groupedBySub.get(sub.id);
        result.push({
          type: "links",
          id: `subscription:${sub.id}`,
          label: sub.name.trim() || "Subscription",
          entries: group?.entries ?? [],
        });
      }
    }
    return result;
  }, [serverCatalog, subs, t]);

  const [expandedBlocks, setExpandedBlocks] = useState<Set<string>>(() =>
    loadExpandedSubscriptions(true),
  );

  const toggleBlock = (id: string) => {
    setExpandedBlocks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveExpandedSubscriptions(next, true);
      return next;
    });
  };

  const totalServersCount = useMemo(() => {
    return blocks.reduce((acc, b) => acc + (b.type === "bundle" ? b.children.length : b.entries.length), 0);
  }, [blocks]);

  const locations = useMemo(() => {
    const rows = new Map<string, { name: string; country: string; index?: number; bundle?: {subscriptionId:string;childKey:string;engine:"singbox"|"xray";childName:string} }>();
    for (const block of blocks) {
      if (block.type === "bundle") {
        for (const child of block.children) {
          rows.set(recentBundleKey(block.id, child.key), {
            name:child.name, country:flagForProfile({tag:child.name,server:child.endpoint?.host,geoipByIp}).code,
            bundle:{subscriptionId:block.id,childKey:child.key,engine:child.engine,childName:child.name}
          });
        }
      } else {
        for (const entry of block.entries) {
          const p=entry.profile;
          if (!isSupported(p)) continue;
          const key=recentProfileKey(block.id, entry);
          if (!key) continue;
          rows.set(key,{name:profileLabel(p),country:flagForProfile({tag:p.tag,server:p.server,geoipByIp}).code,index:entry.profileIndex});
        }
      }
    }
    return rows;
  },[blocks,geoipByIp]);
  const pickerBlocks = !query.trim() || !serverPickerOpen ? blocks : blocks.flatMap<ServerBlock>(block => {
    if (block.type === "bundle") {
      const children = block.children.filter(c => matchesSearch(c.name, locations.get(recentBundleKey(block.id,c.key))?.country ?? "", block.label));
      return children.length ? [{ ...block, children }] : [];
    }
    const entries = block.entries.filter(e => matchesSearch(profileLabel(e.profile), locations.get(recentProfileKey(block.id,e) ?? "")?.country ?? "", block.label));
    return entries.length ? [{ ...block, entries }] : [];
  });
  const pickedKey=activeBundle ? recentBundleKey(activeBundle.subscriptionId, activeBundle.childKey) :
    [...locations].find(([,row])=>row.index===selectedIndex)?.[0];
  const countries=[...new Set([...locations.values()].map(r=>r.country).filter(c=>/^[A-Z]{2}$/.test(c)))].sort().join(" ");
  const matches=[...locations.values()].filter(row=>row.name===connectedName);
  const knownCountries=new Set(matches.map(row=>row.country));
  const code=knownCountries.size===1 ? matches[0].country : flagForProfile({tag:connectedName,geoipByIp}).code;
  const pickedCountry = activeBundle ? locations.get(pickedKey ?? "")?.country : flag?.code;
  const recentRows=recent.filter(key=>locations.has(key));
  const empty = totalServersCount === 0 && !activeBundle;
  const addServer = onAddSub && onAddLinks ? () => setAddSheetOpen(true) : onOpenServers;
  return (
    <div className="atlas-home">
      <AtlasGlobe countries={countries} running={isRunning} statusKnown={vpn.ready} runId={vpn.runId} country={/^[A-Z]{2}$/.test(code)?code:null} bytesPerSecond={(current?.down_bps??0)+(current?.up_bps??0)} />
      <div className="atlas-panel atlas-connection-panel relative flex min-w-0 flex-col gap-2 overflow-clip p-4">
        {/* Top Active Server Selector Pill */}
        <div className="relative z-10 flex w-full items-center justify-between gap-2">
          {empty ? <Button className="atlas-server-trigger atlas-add-first" onClick={addServer}>
            <Plus size={18} />{t("servers.addServer")}
          </Button> : <button
            type="button"
            aria-haspopup="dialog" aria-expanded={serverPickerOpen}
            onClick={() => { setQuery(""); setServerPickerOpen(true); }}
            className="atlas-server-trigger"
          >
            {pickedCountry && /^[A-Z]{2}$/.test(pickedCountry) ? (
              <FlagIcon code={pickedCountry} size={15} className="shrink-0" />
            ) : (
              <Globe size={15} aria-hidden="true"/>
            )}
            <span className="truncate font-medium text-foreground">{flagLabel(serverLine,pickedCountry)}</span>
            <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
          </button>}
        </div>
        <ConnectionControl running={isRunning} transition={isTransition}
          duration={uptimeSecs == null ? null : formatDuration(uptimeSecs)} disabled={vpn.busy || isTransition || !vpn.ready || (!isRunning && !activeBundle && !profiles.length)}
          onToggle={() => { triggerHaptic("medium"); if (isRunning) void vpn.disconnect(); else void onConnect(); }} />
        {showActive && <p className="atlas-active-note">
          {actualName && actualName !== serverLine ? t("home.via")+" "+actualName : t("atlas.otherActive")}
        </p>}
        {connectionError && <ConnectionErrorCard key={connectionError} error={connectionError} onDismiss={vpn.clearError} actions={errorActions} />}
      </div>
      <RecoveryNotice />
      {recentRows.length>0 && <section className="atlas-recent" aria-label={t("atlas.recent")}><h2 className="text-xs text-muted-foreground">{t("atlas.recent")}</h2>
        <MotionList className="divide-y divide-border">{recentRows.map(key=>{
          const row=locations.get(key)!;
          const profile = row.index != null ? profiles[row.index] : undefined;
          const ms = row.bundle ? childLatency.get(row.bundle.subscriptionId + ":" + row.bundle.childKey)
            : profile && isSupported(profile) ? latencyState.byTag.get(profile.tag) : undefined;
          return <button type="button" key={key} data-atlas-choice={key} aria-pressed={key===pickedKey}
            className="atlas-pick-row" onClick={()=>{
              if (key === pickedKey) return;
              triggerHaptic("selection");
              if(row.bundle)void onSelectBundleChild(row.bundle);else if(row.index!=null)onSelect(row.index);
            }}><FlagIcon code={row.country} size={15}/><span className="min-w-0 flex-1 truncate">{flagLabel(row.name,row.country)}</span><ServerLatency ms={ms} /></button>;
        })}</MotionList>
      </section>}

      <HomeTraffic key={JSON.stringify([vpn.since,vpn.state,vpn.runId,pickedKey])} samples={traffic.samples} current={current}
        vpnActive={isRunning} activeProfileName={isRunning?connectedName:null} androidRunId={vpn.runId ?? null}
        testDisabled={!vpn.ready || vpn.busy || (vpn.state !== "running" && vpn.state !== "stopped")}/>

      {/* The full policy editor is one tap away. */}
      <div className="atlas-panel atlas-home-section atlas-mobile-routing flex flex-col justify-between p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Shield className="h-3.5 w-3.5 text-theme-accent" />
            {t("home.perAppRouting")}
          </div>
          <Button size="sm" variant="ghost"
            type="button"
            onClick={onOpenRouting}
          >
            {t("home.manageRouting")}
          </Button>
        </div>
        <button
          type="button"
          onClick={onOpenRouting}
          className="mt-1.5 text-left active:opacity-80"
        >
          <p className="text-xs text-muted-foreground leading-relaxed" title={routingSummary}>
            {routingSummary}
          </p>
          {!!settings.routing.tun_app_list?.length && <span className="line-clamp-2 break-words text-xs text-muted-foreground">{settings.routing.tun_app_list.join(" · ")}</span>}
        </button>
      </div>

      {/* ─── Bento 4: All Servers List & Quick Add ────────────────── */}
      <div className="atlas-panel atlas-home-section flex flex-col p-4">
        <div className="mb-2 flex items-center justify-between px-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Server className="h-3.5 w-3.5 text-theme-accent" />
            <span>{t("servers.all")}</span>
            <span className="atlas-count">
              {totalServersCount}
            </span>
          </div>
          <Button size="sm" variant="outline"
            type="button"
            onClick={() => setAddSheetOpen(true)}

            title={t("servers.addServer")}
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>{t("common.add")}</span>
          </Button>
        </div>

        <div className="divide-y divide-border">
          {blocks.map((block) => {
            const isExpanded = block.type === "manual" || expandedBlocks.has(block.id);
            return (
              <div key={block.id} className="py-1">
                {block.type === "manual" ? (
                  block.entries.length > 1 && (
                    <div className="px-1 py-2 text-[11px] text-muted-foreground/70">
                      {block.label} ({block.entries.length})
                    </div>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleBlock(block.id)}
                    aria-expanded={isExpanded}
                    className="flex w-full items-center justify-between px-1 py-2.5 text-left transition active:opacity-80"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {block.label}
                      </span>
                      <span className="shrink-0 rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {block.type === "bundle" ? block.children.length : block.entries.length}
                      </span>
                    </span>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                        !isExpanded && "-rotate-90",
                      )}
                    />
                  </button>
                )}

                <MotionDisclosure open={isExpanded}>{
                  block.type === "bundle" ? (
                    block.children.length === 0 ? (
                      <p className="px-1 py-2 text-xs text-muted-foreground">
                        {t("servers.noServersLoaded")}
                      </p>
                    ) : (
                      <MotionList as="ul" className="divide-y divide-border">
                        {block.children.map((child) => {
                          const isSel =
                            !!activeBundle &&
                            activeBundle.subscriptionId === block.id &&
                            activeBundle.childKey === child.key;
                          const latency = childLatency.get(`${block.id}:${child.key}`);
                          return (
                            <li className="atlas-server-entry" key={`home-bundle-${block.id}-${child.key}`}>
                              <button data-atlas-choice={recentBundleKey(block.id, child.key)} aria-pressed={isSel}
                                type="button"
                                onClick={() => {
                                  triggerHaptic("selection");
                                  void onSelectBundleChild({
                                    subscriptionId: block.id,
                                    childKey: child.key,
                                    engine: child.engine === "xray" ? "xray" : "singbox",
                                    childName: child.name,
                                  });
                                }}
                                className="atlas-pick-row"
                              >
                                <span
                                  className={cn(
                                    "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition",
                                    isSel
                                      ? "border-theme-accent bg-theme-subtle"
                                      : "border-white/20",
                                  )}
                                >
                                  {isSel && <span className="h-1.5 w-1.5 rounded-full bg-theme-accent" />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-medium text-foreground">
                                    {child.name}
                                  </span>
                                  <ProfileHealthBadge profileRef={{kind:"ready",subscription_id:block.id,child_key:child.key}}/>
                                  {child.endpoint && (
                                    <span className="block truncate text-[11px] text-muted-foreground/80">
                                      {child.endpoint.host}:{child.endpoint.port}
                                    </span>
                                  )}
                                </span>
                                <ServerLatency ms={latency} />
                              </button>
                              <ServerCheck profileRef={{kind:"ready",subscription_id:block.id,child_key:child.key}} />
                            </li>
                          );
                        })}
                      </MotionList>
                    )
                  ) : block.entries.length === 0 ? (
                    <p className="px-1 py-2 text-xs text-muted-foreground">
                      {t("servers.noServersLoaded")}
                    </p>
                  ) : (
                    <MotionList as="ul" className="divide-y divide-border">
                      {block.entries.map((entry) => {
                        const profile = entry.profile;
                        const supported = isSupported(profile);
                        const { code } = flagForProfile({
                          tag: supported ? profile.tag : undefined,
                          server: supported ? profile.server : undefined,
                          geoipByIp,
                        });
                        const ep = supported ? profileEndpoint(profile) : null;
                        const latency = supported ? latencyState.byTag.get(profile.tag) : undefined;
                        return (
                          <li className="atlas-server-entry" key={entry.manualId ?? `home-server-${entry.profileIndex}`}>
                            <button data-atlas-choice={recentProfileKey(block.id, entry)} aria-pressed={entry.selected}
                              type="button"
                              onClick={() => {
                                if (supported) {
                                  triggerHaptic("selection");
                                  onSelect(entry.profileIndex);
                                }
                              }}
                              disabled={!supported}
                              className="atlas-pick-row"
                            >
                              <span
                                className={cn(
                                  "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition",
                                  entry.selected
                                    ? "border-theme-accent bg-theme-subtle"
                                    : "border-white/20",
                                )}
                              >
                                {entry.selected && <span className="h-1.5 w-1.5 rounded-full bg-theme-accent" />}
                              </span>

                              {code ? (
                                <FlagIcon code={code} size={18} className="shrink-0" />
                              ) : (
                                <span className="text-base">🌐</span>
                              )}

                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-foreground">
                                  {flagLabel(profileLabel(profile),code)}
                                </span>
                                <ProfileHealthBadge profileIndex={entry.profileIndex}/>
                                <span className="block truncate font-mono text-[11px] text-muted-foreground/80">
                                  {supported ? ep : "unsupported link"}
                                </span>
                              </span>

                              <ServerLatency ms={latency} />
                            </button>
                            {supported && <ServerCheck profileIndex={entry.profileIndex} />}
                          </li>
                        );
                      })}
                    </MotionList>
                  )
                }</MotionDisclosure>
              </div>
            );
          })}
        </div>
      </div>

      {/* ─── Server Picker Bottom Sheet ───────────────────────────── */}
      <Sheet
        open={serverPickerOpen}
        onClose={() => setServerPickerOpen(false)}
        title={t("home.selectServer")}
      >
        <div className="space-y-3 pb-4">
          <ServerSearch value={query} onChange={setQuery} />
          {!pickerBlocks.length && query.trim() && <p className="atlas-no-matches" role="status">{t("servers.noServersMatch")}</p>}
          <button hidden={!!query.trim() || !profiles.length} aria-pressed={selectedIndex === -1 && !activeBundle}
            type="button"
            onClick={() => {
              onSelect(-1);
              setServerPickerOpen(false);
            }}
            className="atlas-pick-row"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs">
              ∞
            </span>
            <div className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{t("servers.autoBestLatency")}</span>
            </div>
          </button>

          {pickerBlocks.map((block) => (
            <div key={`sheet-block-${block.id}`} className="space-y-1.5 pt-1">
              <p className="px-1 text-[11px] text-muted-foreground">
                {block.label}
              </p>
              {block.type === "bundle" ? (
                <div className="space-y-1">
                  {block.children.map((child) => {
                    const isSel =
                      !!activeBundle &&
                      activeBundle.subscriptionId === block.id &&
                      activeBundle.childKey === child.key;
                    const latency = childLatency.get(`${block.id}:${child.key}`);
                    return (
                      <button data-atlas-choice={recentBundleKey(block.id, child.key)} aria-pressed={isSel}
                        key={`sheet-child-${child.key}`}
                        type="button"
                        onClick={() => {
                          void onSelectBundleChild({
                            subscriptionId: block.id,
                            childKey: child.key,
                            engine: child.engine === "xray" ? "xray" : "singbox",
                            childName: child.name,
                          });
                          setServerPickerOpen(false);
                        }}
                        className="atlas-pick-row"
                      >
                        <FlagIcon code={locations.get(recentBundleKey(block.id,child.key))?.country ?? "??"} size={18}/>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{flagLabel(child.name,locations.get(recentBundleKey(block.id,child.key))?.country)}</span>
                        <ServerLatency ms={latency} />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-1">
                  {block.entries.map((entry) => {
                    const profile = entry.profile;
                    const supported = isSupported(profile);
                    const { code } = flagForProfile({
                      tag: supported ? profile.tag : undefined,
                      server: supported ? profile.server : undefined,
                      geoipByIp,
                    });
                    const latency = supported ? latencyState.byTag.get(profile.tag) : undefined;
                    return (
                      <button data-atlas-choice={recentProfileKey(block.id, entry)} aria-pressed={entry.selected}
                        key={entry.manualId ?? `sheet-entry-${entry.profileIndex}`}
                        type="button"
                        onClick={() => {
                          if (supported) {
                            triggerHaptic("selection");
                            onSelect(entry.profileIndex);
                            setServerPickerOpen(false);
                          }
                        }}
                        disabled={!supported}
                        className="atlas-pick-row"
                      >
                        {code ? (
                          <FlagIcon code={code} size={16} className="shrink-0" />
                        ) : (
                          <span className="text-sm">🌐</span>
                        )}
                        <span className="min-w-0 flex-1 text-sm font-medium"><span className="block truncate">{flagLabel(profileLabel(profile),code)}</span><ProfileHealthBadge profileIndex={entry.profileIndex}/></span>
                        <ServerLatency ms={latency} />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </Sheet>

      {/* ─── Add Subscription / Link Sheet ───────────────────────── */}
      {onAddSub && onAddLinks && (
        <AddSubscriptionSheet
          open={addSheetOpen}
          onClose={() => setAddSheetOpen(false)}
          onAdd={onAddSub}
          onAddLinks={onAddLinks}
        />
      )}
    </div>
  );
}
