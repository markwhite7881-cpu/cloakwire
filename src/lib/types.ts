// Shapes that mirror the Rust side (see src-tauri/src/parser/mod.rs).
// Tauri serde-deserialises them into these directly.

export type AppError = { kind: string; message: string };

export type Status =
  | "stopped"
  | "starting"
  | "running"
  | "crashed"
  | "stopping";

export interface StatusReport {
  status: Status;
  pid: number | null;
  uptime_secs: number | null;
  last_exit_code: number | null;
  last_error: string | null;
  engine?: EngineKind | null;
  profile_key?: string | null;
  profile_name?: string | null;
  run_id?: string | null;
}

export interface LogLine {
  ts: string;
  stream: "stdout" | "stderr" | "system";
  line: string;
}

export interface SingboxVersion {
  version: string;
  environment: string;
  revision: string;
  raw: string;
}

export interface BinaryInfo {
  path: string;
  exists: boolean;
  size_bytes: number;
}

/** One running process. Returned by the `list_processes` Tauri command. */
export interface ProcessInfo {
  pid: number;
  name: string;
}

// --- Subscription service -------------------------------------------------
//
// Mirrors `src-tauri/src/subscriptions/model.rs`. The Rust service owns
// the subscription state machine: validation, fetch, classification
// (URI list / base64 / Clash YAML / sing-box outbound array) and
// persistence. The frontend only sees sanitized summaries — URLs and
// provider responses never reach the WebView after the initial
// `addSubscription` call resolves.

export type SubscriptionKind = "auto" | "link_list" | "singbox_bundle" | "xray_bundle";
export type EngineKind = "singbox" | "xray";
export type SubscriptionErrorKind =
  | "subscription"
  | "subscription_auth"
  | "subscription_expired"
  | "device_limit"
  | "payload_too_large"
  | "unsafe_redirect"
  | "ambiguous_config"
  | "validation"
  | "engine_unavailable"
  | "unsafe_config";

export interface SubscriptionUserinfo {
  upload?: number;
  download?: number;
  total?: number;
  /** ISO 8601 timestamp. */
  expire?: string;
}

export interface ProviderMetadata {
  profile_title?: string;
  update_interval_minutes?: number;
  update_interval_hours?: number;
  profile_web_page_url?: string;
  support_url?: string;
  userinfo?: SubscriptionUserinfo;
  upload_bytes?: number;
  download_bytes?: number;
  total_bytes?: number;
  /** ISO 8601 timestamp. */
  expires_at?: string;
}

export interface SubscriptionFailure {
  kind: SubscriptionErrorKind;
  message: string;
}

export interface ChildProfileSummary {
  source_revision?: string;
  key: string;
  name: string;
  engine: EngineKind;
  /** Dial endpoint of the child's proxy outbound (latency probes). */
  endpoint?: { host: string; port: number } | null;
}

export interface SubscriptionSummary {
  id: string;
  name: string;
  kind: SubscriptionKind;
  engine: EngineKind | null;
  interval_minutes: number;
  active_child_key: string | null;
  children: ChildProfileSummary[];
  metadata: ProviderMetadata;
  /** ISO 8601 timestamp. */
  last_success_at: string | null;
  last_http_status: number | null;
  last_error: SubscriptionFailure | null;
  /** Persisted server count (links or bundle children) — wire name
   *  matches the Rust field. */
  server_count?: number;
}

export interface SubscriptionLinkRef {
  subscription_id: string;
  link_key: string;
}

export interface SubscriptionLinkSummary {
  source_revision?: string;
  key: string;
  label: string;
  protocol: string;
}

export interface SubscriptionOutbounds {
  subscription_id: string;
  links: SubscriptionLinkSummary[];
}

export interface SubscriptionSnapshot {
  subscriptions: SubscriptionSummary[];
  link_outbounds: SubscriptionOutbounds[];
}

export interface AddSubscriptionInput {
  name: string;
  url: string;
  intervalMinutes: number;
}

/**
 * Device-wide HWID configuration returned by `get_device_hwid` /
 * `set_custom_hwid`. `effective` is what the next fetch will send;
 * `auto` is the per-install UUID the device generated; `custom` is
 * the user-pinned override (when set, `effective` equals `custom`).
 * 2026-08-20.
 */
export interface DeviceHwidInfo {
  effective: string;
  auto: string | null;
  custom: string | null;
}

export interface UnavailableRoutingRule {
  rule_id: string;
  label: string;
  reason: "process_matcher" | "unsupported_matcher" | "unsupported_action" | "missing_outbound_tag" | "missing_balancer_tag";
}

export interface RoutingApplicability {
  applied_rule_ids: string[];
  unavailable: UnavailableRoutingRule[];
}

export interface ManagedLaunchResult {
  status: StatusReport;
  config_path: string;
  profile_count: number;
  routing: RoutingApplicability;
}

export interface LegacySubscriptionInput {
  id: string;
  name: string;
  url: string;
  intervalMinutes: number;
}

export interface RefreshSubscriptionResult {
  subscription: SubscriptionSummary;
  selection_changed: boolean;
}

export interface HomeProfileMetadata {
  country_code: string | null;
  latency_ms: number | null;
}

// --- Parser (
export type Transport =
  | { kind: "tcp" }
  | { kind: "ws"; path?: string; headers: Array<[string, string]> }
  | { kind: "http"; host: string[]; path?: string }
  | {
      kind: "xhttp";
      host: string[];
      path?: string;
      mode?: string;
    }
  | {
      kind: "splithttp";
      host: string[];
      path?: string;
      mode?: string;
    }
  | {
      kind: "httpupgrade";
      host: string[];
      path?: string;
    }
  | {
      kind: "grpc";
      service_name?: string;
      idle_timeout?: string;
      ping_timeout?: string;
    }
  | { kind: "udp" };

export interface TlsCfg {
  enabled: boolean;
  server_name?: string;
  alpn: string[];
  fingerprint?: string;
  reality?: { public_key: string; short_id: string; spider_x?: string };
  allow_insecure: boolean;
  ech?: { config: string };
}

export interface VlessOut {
  tag: string;
  server: string;
  port: number;
  uuid: string;
  flow?: string;
  encryption?: string;
  transport: Transport;
  tls: TlsCfg;
}

export interface VmessOut {
  tag: string;
  server: string;
  port: number;
  uuid: string;
  alter_id: number;
  cipher: "auto" | "aes128gcm" | "chacha20poly1305" | "none";
  transport: Transport;
  tls: TlsCfg;
}

export interface TrojanOut {
  tag: string;
  server: string;
  port: number;
  password: string;
  transport: Transport;
  tls: TlsCfg;
}

export interface SsOut {
  tag: string;
  server: string;
  port: number;
  method: string;
  password: string;
  plugin?: string;
  plugin_opts?: string;
}

export interface Hy2Out {
  tag: string;
  server: string;
  port: number;
  password: string;
  tls: TlsCfg;
  obfs?: { type: string; password: string };
  up_mbps?: number;
  down_mbps?: number;
}

export interface TuicOut {
  tag: string;
  server: string;
  port: number;
  uuid: string;
  password: string;
  congestion_control: "cubic" | "new_reno" | "bbr";
  udp_relay_mode: "native" | "quic";
  tls: TlsCfg;
}

export interface ActiveChildConfig {
  source_revision?:string;
  engine: EngineKind;
  child_key: string;
  child_name: string;
  /** Full engine config as a JSON string. For sing-box the string
   *  is a complete sing-box config; for xray it is a complete xray
   *  config (the Kotlin side extracts `outbounds[]`). */
  config: string;
}

export type Outbound =
  | ({ protocol: "vless" } & VlessOut)
  | ({ protocol: "vmess" } & VmessOut)
  | ({ protocol: "trojan" } & TrojanOut)
  | ({ protocol: "shadowsocks" } & SsOut)
  | ({ protocol: "hysteria2" } & Hy2Out)
  | ({ protocol: "tuic" } & TuicOut)
  | { protocol: "unsupported"; raw: string; reason: string };

export type Engine = "sing-box" | "xray";

export interface ParseFailure {
  line: string;
  error: AppError;
}

export interface ParseLinksResult {
  outbounds: Outbound[];
  failures: ParseFailure[];
}

/**
 * Result of `parse_input` — handles a mixed blob of share-links
 * AND subscription URLs. HTTP(S) URLs are surfaced separately so
 * the UI can promote them to the subscriptions list.
 */
export interface ParsedInput {
  outbounds: Outbound[];
  /** HTTP(S) URLs to be added as subscriptions. */
  subscriptions: string[];
  failures: ParseFailure[];
}

export type TunnelMode = "tun" | "system_proxy" | "both" | "none";
export type KillSwitchMode = "off" | "on_drop" | "always_on";

/**
 * Routing 2.0 — flat per-rule + rule-set list.
 *
 * Replaces the old `RoutingOptions` of 7 boolean flags. Existing
 * v0.1.0 settings are migrated silently in `App.tsx#loadSettings`.
 *
 * Shape mirrors sing-box 1.14+ config (`route.rules[]`, `route.rule_set[]`)
 * with a couple of UI-only fields on `CustomRule`:
 *   - `id` — stable React key
 *   - `label` — human-friendly name shown in the list
 *   - `enabled` — UI-only toggle; excluded rules are filtered out before
 *     generating config, not serialized as `invert: true`
 */

/** Action attached to a rule. Mirrors sing-box rule_action. */
export type RuleAction =
  | { kind: "route"; outbound: string }
  | { kind: "reject" }
  | { kind: "hijack-dns" }
  | { kind: "sniff"; sniffer?: string[]; timeout?: string }
  | { kind: "resolve"; server?: string; strategy?: string };

/** All matchers supported in this build (sing-box 1.14+). */
export interface RuleMatchers {
  // network / inbound
  inbound?: string[];
  ip_version?: 4 | 6;
  network?: ("tcp" | "udp" | "icmp")[];
  auth_user?: string[];
  // domain
  domain?: string[];
  domain_suffix?: string[];
  domain_keyword?: string[];
  domain_regex?: string[];
  // ip
  ip_cidr?: string[];
  source_ip_cidr?: string[];
  ip_is_private?: boolean;
  source_ip_is_private?: boolean;
  // port
  port?: number[];
  port_range?: string[];
  source_port?: number[];
  source_port_range?: string[];
  // process (Win/Mac)
  process_name?: string[];
  process_path?: string[];
  process_path_regex?: string[];
  // sniff
  protocol?: string[];
  client?: string[];
  // reference
  rule_set?: string[];
  rule_set_ip_cidr_match_source?: boolean;
}

/** One user-visible rule in the routing list. */
export interface CustomRule {
  /** Stable id, used as React key. */
  id: string;
  /** Human label, e.g. "Telegram" or "Work split-tunnel". */
  label?: string;
  /** UI-only — disabled rules are skipped at config-generation time. */
  enabled: boolean;
  matchers: RuleMatchers;
  /**
   * sing-box `invert` flag — match everything *except* these
   * conditions. Lives on the rule (not the matchers) per sing-box 1.14+.
   */
  invert?: boolean;
  action: RuleAction;
}

/** A reference to a sing-box rule-set. */
export interface CustomRuleSet {
  /** Unique tag referenced from `RuleMatchers.rule_set`. */
  tag: string;
  type: "remote" | "local" | "inline";
  format?: "source" | "binary";
  url?: string;
  path?: string;
  /** Inline rules (only when type === "inline"). */
  rules?: RuleMatchers[];
  /** Update interval, e.g. "1d". Defaults to "1d" for remote. */
  update_interval?: string;
  /** UI-only. Disabled rule-sets are omitted at config-generation time. */
  enabled: boolean;
}

/**
 * Routing 2.0 — full routing config.
 *
 * Note: this is intentionally a *replacement* for the v0.1.0 boolean
 * shape. See `migrateRoutingV1ToV2` in `App.tsx` for the conversion.
 */
export interface RoutingOptions {
  /** Ordered rule list (first match wins). */
  rules: CustomRule[];
  /** External rule-sets (Loyalsoldier / meta-rules-dat / custom URL). */
  rule_sets: CustomRuleSet[];
  /**
   * Process names (e.g. `"telegram.exe"`, `"chrome"`) that should
   * route through the VPN. Synthesised as a `process_name` rule
   * that matches FIRST in the generated `route.rules` (before
   * anything in `rules[]`). Empty by default.
   *
   * The default outbound for matched traffic is `auto` (urltest
   * picks the fastest server), so the user doesn't need to pin a
   * specific server.
   */
  vpn_processes: string[];
  /**
   * Process names that should bypass the VPN (go direct). Same
   * shape as `vpn_processes` but synthesised as a rule that
   * routes to `direct`. Matches FIRST so a process can't be in
   * both lists (the more specific "direct" wins). Empty by default.
   */
  direct_processes: string[];
  /** Always-on sniff action pushed at the top of `route.rules`. */
  sniff: boolean;
  /** `route.final` outbound tag. */
  final_outbound: string;
  /** `route.auto_detect_interface` — prevents TUN routing loop on Win/Mac. */
  auto_detect_interface: boolean;
  /** `route.default_domain_resolver` tag (usually "local"). */
  default_domain_resolver: string;
  /**
   * Android only: which apps the VpnService captures at all.
   * Values mirror the Rust side (`config/mod.rs`): "all" (default),
   * "include" (only `tun_app_list` uses the VPN), "exclude"
   * (everything except `tun_app_list`). Ignored on desktop.
   */
  tun_app_mode?: "all" | "include" | "exclude";
  /** Android only: package names for `tun_app_mode`. */
  tun_app_list?: string[];
}

/** v0.1.0 routing shape — only used by the silent migration. */
export interface RoutingOptionsV1 {
  bypass_lan: boolean;
  reject_ipv6: boolean;
  block_ads: boolean;
  bypass_cn: boolean;
  bypass_ru: boolean;
  block_quic: boolean;
  final_outbound: string;
}

export interface ClashApiOptions {
  external_controller: string;
  default_controller: string;
  secret: string | null;
}

export interface GeneratorSettings {
  tunnel_mode: TunnelMode;
  kill_switch: KillSwitchMode;
  block_ipv6: boolean;
  routing: RoutingOptions;
  clash_api: ClashApiOptions;
  tun_interface_name: string | null;
  mixed_port: number | null;
  local_dns: string | null;
  remote_dns: string | null;
  /**
   * Tag of the outbound that the `proxy` selector should boot
   * pinned to. `null` or `"auto"` → `auto` urltest decides.
   * Any other value → the matching server is used as the
   * default so the very first request after sing-box starts
   * goes through it (no urltest "flash").
   */
  default_outbound: string | null;
  /**
   * Run the post-start connection check (default: on). The check is
   * diagnostic only — it never stops a working tunnel.
   */
  verify_after_start?: boolean;
}

// --- 
export interface DelayRecord {
  time: string;
  delay: number;
}

export interface ProxyInfo {
  type: string; // "Selector" | "URLTest" | "VLESS" | "Direct" | "Block" | …
  all: string[];
  now: string | null;
  history: DelayRecord[];
}

export interface ProxiesResponse {
  proxies: Record<string, ProxyInfo>;
}

// --- 
export interface TrafficSample {
  up_bps: number;
  down_bps: number;
  up_total: number;
  down_total: number;
  ts_ms: number;
}

// --- 
export interface Subscription {
  /** Stable id, used as the React key. */
  id: string;
  /** Human label, e.g. "Work proxy". */
  name: string;
  /** Full URL the provider gave us. */
  url: string;
  /** Auto-refresh interval in minutes. 0 disables. */
  intervalMinutes: number;
  /** ISO timestamp of the last successful fetch. */
  lastFetchedAt: string | null;
  /** Number of profiles last fetched. */
  lastCount: number;
  /** Persisted server count from Rust (links or bundle children) —
   *  survives restarts, unlike a fetch-result-only count. */
  serverCount?: number;
  /** Last error message (if any). */
  lastError: string | null;
  /** Last error kind (parse / network / etc.). */
  lastErrorKind: string | null;
  /** What kind of subscription this is. Drives the picker mode. */
  kind: SubscriptionKind;
  /** Engine that bundle subscriptions need (singbox / xray). null
   *  for link_list subscriptions. */
  engine: EngineKind | null;
  /** The currently selected bundle child. null for link_list or
   *  bundles that have never been picked. */
  activeChildKey: string | null;
  /** Bundle children. Empty for link_list subscriptions. */
  children: ChildProfileSummary[];
}

export interface LeakStatusReport {
  ip: string;
  country: string;
  isp: string;
  ipv6_detected: boolean;
  dns_server: string | null;
}

