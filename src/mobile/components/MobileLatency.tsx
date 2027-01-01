import { createContext, useContext, useEffect, useState } from "react";
import { ServerLatency } from "@/components/ServerLatency";
import { ProfileHealthContext } from "@/components/ProfileHealthBadge";
import { api } from "@/lib/api";
import { ServerLatencyCache, SERVER_CHECK_INTERVAL_MS } from "@/lib/serverLatencyCache";
import type { ProfileEvidence } from "@/lib/profileEvidence";
import type { Outbound, Subscription } from "@/lib/types";
import { latencySample, targetKey, tcpTarget, type Sample, type Target } from "../lib/latency";

const cache = new ServerLatencyCache();
const batchSize = 12;
export const SessionLatency = createContext<ProfileEvidence | null>(null);

export function useMobileLatency(profiles: Outbound[], subs: Subscription[]) {
  const {sources, history, attempt} = useContext(ProfileHealthContext);
  const session = useContext(SessionLatency);
  const checks = [...(history ?? [])];
  if (session) checks.push(session);
  if (attempt) checks.push(attempt);

  const targets = profiles.map(tcpTarget);
  const endpoints = new Map<string, Target>();
  for (const target of targets) if (target) endpoints.set(targetKey(target), target);
  const children = new Map<string, Target>();
  for (const sub of subs) for (const child of sub.children) {
    if (!child.endpoint) continue;
    const target = {host: child.endpoint.host, port: child.endpoint.port};
    endpoints.set(targetKey(target), target);
    children.set(JSON.stringify([sub.id,child.key]), target);
  }

  // One hourly TCP cache across both tabs, including ready profiles.
  const signature = JSON.stringify([...endpoints.values()]);
  const [values, setValues] = useState(new Map<string, number>());
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const list: Target[] = JSON.parse(signature);
    async function refresh() {
      const next = new Map<string, number>();
      for (let i = 0; i < list.length && !cancelled; i += batchSize) {
        await Promise.all(list.slice(i,i+batchSize).map(async target => {
          const { host, port } = target;
          const ms = await cache.get(host, port, () => api.pingEndpoint(host, port, 2000));
          if (ms != null) next.set(targetKey(target), ms);
        }));
        if (!cancelled && (i === 0 || i + batchSize >= list.length || i % (5 * batchSize) === 0)) {
          setValues(new Map(next));
        }
      }
      if (!cancelled) timer = window.setTimeout(refresh, SERVER_CHECK_INTERVAL_MS);
    }
    if (list.length && "__TAURI_INTERNALS__" in window) void refresh();
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [signature]);

  const now = Date.now();
  const tcp = (target?: Target) => target && values.get(targetKey(target));
  const readySources = new Map<string, typeof sources[number]>();
  for (const source of sources) {
    const ref = source?.profile_ref;
    if (ref?.kind === "ready") readySources.set(JSON.stringify([ref.subscription_id,ref.child_key]),source);
  }
  return {
    profile: (index: number) => latencySample(tcp(targets[index]), sources[index], checks, now),
    child(subscriptionId: string, childKey: string) {
      const key = JSON.stringify([subscriptionId,childKey]);
      return latencySample(tcp(children.get(key)),readySources.get(key),checks,now);
    },
  };
}

export function MobileLatency({ sample }: { sample: Sample | undefined }) {
  if (!sample) return <ServerLatency ms={undefined} />;
  return <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] tabular-nums text-muted-foreground">
    <span>{sample.protocol}</span>
    {sample.ms < 1 ? <span>&lt;1ms</span> : <ServerLatency ms={sample.ms} compact />}
  </span>;
}
