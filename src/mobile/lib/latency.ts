import type { Outbound } from "@/lib/types";
import { sameSource, type ProfileEvidence, type ProfileSource } from "@/lib/profileEvidence";
import { SERVER_CHECK_INTERVAL_MS } from "@/lib/serverLatencyCache";

export type Target = { host: string; port: number };
export type Sample = { protocol: "TCP" | "HTTPS"; ms: number };

export function tcpTarget(profile: Outbound): Target | undefined {
  if (profile.protocol === "unsupported" || profile.protocol === "tuic" || profile.protocol === "hysteria2") return;
  return { host: profile.server, port: profile.port };
}

export function targetKey(target: Target) {
  return JSON.stringify([target.host, target.port]);
}

function valid(ms: number | null | undefined): ms is number {
  return ms != null && Number.isFinite(ms) && ms >= 0;
}

// A fast TCP handshake with a shared entry point says nothing about a
// particular route. Only use HTTPS evidence for the exact profile revision.
export function latencySample(
  tcp: number | undefined, source: ProfileSource | null | undefined,
  checks: readonly ProfileEvidence[], now: number,
): Sample | undefined {
  let latest: ProfileEvidence | undefined;
  for (const check of checks) {
    const age = now - check.checked_at;
    if (check.kind !== "access" || check.outcome === "checking" ||
        !(age >= 0 && age < SERVER_CHECK_INTERVAL_MS) || !sameSource(source, check.source)) continue;
    if (!latest || latest.checked_at <= check.checked_at) latest = check;
  }
  if (latest?.outcome === "failed") return;
  if (latest?.outcome === "passed" && valid(latest.latency_ms)) {
    return { protocol: "HTTPS", ms: latest.latency_ms };
  }
  if (valid(tcp)) return { protocol: "TCP", ms: tcp };
}
