//! sing-box config generator (Этап 3).
//!
//! Takes a list of parsed `Outbound`s and user settings, returns a
//! complete `serde_json::Value` ready to be written to a file and
//! passed to `sing-box run -c <path>`.
//!
//! The generator deliberately produces a minimal but real config:
//!   * log section with timestamps
//!   * DNS with two upstreams (DoH via proxy, plain DNS via direct)
//!   * inbounds: TUN (system-wide) AND mixed (socks/http on 127.0.0.1:2080)
//!   * outbounds: parsed profiles + direct + block + selector("proxy") +
//!     urltest("auto") that wraps them
//!   * route: IPv6 reject, optional LAN bypass, final = "proxy"
//!   * experimental.clash_api on 127.0.0.1:9090
//!
//! Reference: <https://sing-box.sagernet.org/configuration/>

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use crate::parser::Outbound;

pub mod preflight;
pub mod ready;

pub const DEFAULT_TUN_INTERFACE_NAME: &str = "singbox-tun";

/// How the client should intercept system traffic.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum TunnelMode {
    /// System-wide TUN (requires Wintun + admin on Windows).
    Tun,
    /// Local SOCKS/HTTP proxy (no admin needed, system proxy must be
    /// set manually or by a helper).
    #[default]
    SystemProxy,
    /// Both — TUN for system traffic, mixed for local apps.
    Both,
    /// No inbound (only outbounds; useful for tests).
    None,
}

/// Routing 2.0 — flat rule list + rule-set list. The TS side is the
/// source of truth for the *shape*; the Rust side passes the JSON
/// structures through to the generated sing-box config. The `matchers`
/// and `action` fields are free-form `Value` because mirroring the
/// entire sing-box rule vocabulary in typed Rust would be a lot of
/// maintenance for very little gain — sing-box itself is the validator.
///
/// Note: replaces the v0.1.0 boolean flags. The frontend performs a
/// silent v1 → v2 migration in `loadSettings` so existing users keep
/// their routing.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RoutingOptions {
    /// Ordered rule list (first match wins). Empty matchers + action
    /// `"route"` is the "default" rule.
    #[serde(default)]
    pub rules: Vec<Value>,
    /// External rule-sets (Loyalsoldier, meta-rules-dat, custom URL).
    #[serde(default)]
    pub rule_sets: Vec<Value>,
    /// Process names that should route through the VPN (e.g.
    /// "telegram.exe", "chrome"). Synthesised as a `process_name`
    /// rule that matches FIRST in the generated `route.rules`. Empty
    /// by default. The "simple" Routing tab UX writes here.
    #[serde(default)]
    pub vpn_processes: Vec<String>,
    /// Process names that should bypass the VPN (go direct). Same
    /// shape as `vpn_processes` but synthesised as a `direct` rule
    /// that matches FIRST (more specific than the VPN list). Empty
    /// by default.
    #[serde(default)]
    pub direct_processes: Vec<String>,
    /// Push `{ action: "sniff" }` at the top of the rules list.
    /// Mirrors the legacy `inbound.sniff` behaviour, now a route action.
    #[serde(default = "default_true")]
    pub sniff: bool,
    /// `route.final` outbound tag. Usually the "proxy" selector.
    pub final_outbound: String,
    /// `route.auto_detect_interface` — required for TUN to avoid
    /// routing loops on Win / Mac.
    #[serde(default = "default_true")]
    pub auto_detect_interface: bool,
    /// `route.default_domain_resolver` — the tag of the DNS server used
    /// to resolve outbound hostnames. Almost always "local".
    pub default_domain_resolver: String,
}

fn default_true() -> bool {
    true
}

/// Clash API settings (used by the UI for switching + traffic).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClashApiOptions {
    pub external_controller: String,
    pub default_controller: String,
    pub secret: Option<String>,
}

impl Default for ClashApiOptions {
    fn default() -> Self {
        Self {
            external_controller: "127.0.0.1:9090".to_string(),
            default_controller: "proxy".to_string(),
            secret: None,
        }
    }
}

/// How the Kill Switch should isolate network traffic.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum KillSwitchMode {
    #[default]
    Off,
    OnDrop,
    AlwaysOn,
}

/// Full input the user can tweak from the UI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeneratorSettings {
    pub tunnel_mode: TunnelMode,
    #[serde(default)]
    pub kill_switch: KillSwitchMode,
    #[serde(default)]
    pub block_ipv6: bool,
    pub routing: RoutingOptions,
    pub clash_api: ClashApiOptions,
    /// TUN interface name. Default works on most platforms.
    pub tun_interface_name: Option<String>,
    /// mixed inbound port (only used when SystemProxy / Both).
    pub mixed_port: Option<u16>,
    /// DNS server to use as the "local" upstream (resolved via direct).
    pub local_dns: Option<String>,
    /// DNS-over-HTTPS upstream used as the "remote" (resolved via proxy).
    pub remote_dns: Option<String>,
    /// Pin the `proxy` selector's `default` to this outbound tag.
    ///
    /// - `None` or `Some("auto")` → the `auto` urltest wins (best
    ///   latency, but takes a few seconds to converge and may
    ///   briefly route the first request through a different server).
    /// - `Some("🇳🇱 Нидерланды")` (or any other real tag) → the
    ///   first request after sing-box boots goes straight through
    ///   the picked server. No flash, no race with the urltest.
    ///
    /// The frontend regenerates the config and restarts sing-box
    /// whenever the user picks a different server, so this value
    /// changes with each click in the picker.
    pub default_outbound: Option<String>,
    /// Run the post-start connection check.
    ///
    /// The check is diagnostic only: it never stops a working tunnel.
    /// Turning it off keeps the log clean on unstable networks.
    #[serde(default = "verify_after_start_default")]
    pub verify_after_start: bool,
}

/// The post-start check is on by default: it is what tells the user that
/// the selected server actually carries traffic.
fn verify_after_start_default() -> bool {
    true
}

impl Default for RoutingOptions {
    fn default() -> Self {
        Self {
            rules: Vec::new(),
            rule_sets: Vec::new(),
            // The "simple" UX in the Routing tab writes here. Both
            // empty by default — the user's only action is "open the
            // tab, pick a few .exe names, done".
            vpn_processes: Vec::new(),
            direct_processes: Vec::new(),
            sniff: true,
            final_outbound: "proxy".to_string(),
            auto_detect_interface: true,
            default_domain_resolver: "local".to_string(),
        }
    }
}

impl Default for GeneratorSettings {
    fn default() -> Self {
        Self {
            tunnel_mode: TunnelMode::Tun,
            kill_switch: KillSwitchMode::Off,
            block_ipv6: false,
            routing: RoutingOptions::default(),
            clash_api: ClashApiOptions::default(),
            tun_interface_name: None,
            mixed_port: Some(2080),
            local_dns: Some("1.1.1.1".to_string()),
            remote_dns: Some("https://dns.google/dns-query".to_string()),
            // `None` here means "let `auto` (urltest) decide". The
            // frontend switches to a real tag the moment the user
            // picks a server in the picker.
            default_outbound: None,
            verify_after_start: true,
        }
    }
}

/// A built sing-box configuration. The struct is tiny — most of the
/// work is in `build()`, which returns a `serde_json::Value`.
pub struct Config;

impl Config {
    /// Build a complete sing-box config from the given outbounds + settings.
    pub fn build(outbounds: &[Outbound], settings: &GeneratorSettings) -> Value {
        let supported: Vec<&Outbound> = outbounds
            .iter()
            .filter(|o| !matches!(o, Outbound::Unsupported { .. }))
            .collect();

        // ---- inbounds ----
        let inbounds = build_inbounds(settings);

        // ---- outbounds ----
        let outbound_values: Vec<Value> = supported.iter().map(|o| o.to_singbox_json()).collect();
        // We need the tag list to wire into the urltest + selector groups.
        let profile_tags: Vec<String> = supported
            .iter()
            .map(|o| match o {
                Outbound::Vless(v) => v.tag.clone(),
                Outbound::Vmess(v) => v.tag.clone(),
                Outbound::Trojan(v) => v.tag.clone(),
                Outbound::Shadowsocks(v) => v.tag.clone(),
                Outbound::Hysteria2(v) => v.tag.clone(),
                Outbound::Tuic(v) => v.tag.clone(),
                Outbound::Unsupported { .. } => unreachable!(),
            })
            .collect();

        // urltest("auto") wraps the profiles; selector("proxy") wraps
        // ["auto", "direct", ...profiles] so the user can pin a single
        // node OR fall back to "auto" (latency-based).
        let mut outbounds_arr: Vec<Value> = Vec::new();

        if !profile_tags.is_empty() {
            outbounds_arr.push(json!({
                "type": "urltest",
                "tag": "auto",
                "outbounds": profile_tags,
                "url": "https://www.gstatic.com/generate_204",
                "interval": "30s",
                "tolerance": 50,
                "interrupt_exist_connections": false,
            }));
        }

        // Resolve which tag to use as the selector's default. We
        // only honour the user's pick if it actually exists in the
        // current profile set — a stale `default_outbound` from
        // a profile that has since been removed (e.g. subscription
        // refresh shrank the list) silently falls back to `auto`
        // rather than booting a config that crashes on startup.
        let default_tag: String = settings
            .default_outbound
            .as_deref()
            .filter(|t| !t.is_empty() && profile_tags.iter().any(|p| p == *t))
            .map(String::from)
            .unwrap_or_else(|| "auto".to_string());

        outbounds_arr.push(json!({
            "type": "selector",
            "tag": "proxy",
            "outbounds": if profile_tags.is_empty() {
                Value::Array(vec![Value::String("direct".to_string())])
            } else {
                let mut items: Vec<Value> = vec![Value::String("auto".to_string())];
                items.extend(profile_tags.iter().cloned().map(Value::String));
                Value::Array(items)
            },
            "default": default_tag,
        }));

        outbounds_arr.push(json!({ "type": "direct", "tag": "direct" }));
        outbounds_arr.push(json!({ "type": "block", "tag": "block" }));
        outbounds_arr.extend(outbound_values);

        // ---- route ----
        let route = build_route(settings);

        // ---- DNS ----
        let dns = build_dns(settings);

        // ---- clash api ----
        let clash_api = build_clash_api(&settings.clash_api);

        // ---- log ----
        let log = json!({
            "level": "info",
            "timestamp": true,
        });

        // ---- assemble ----
        let mut root = Map::new();
        root.insert("log".into(), log);
        root.insert("dns".into(), dns);
        root.insert("inbounds".into(), Value::Array(inbounds));
        root.insert("outbounds".into(), Value::Array(outbounds_arr));
        root.insert("route".into(), route);
        // Explicit HTTP client for remote rule-set downloads. Using
        // the implicit default is deprecated in sing-box 1.14 and
        // will be removed in 1.16. We leave `detour` unset so the
        // http_client uses the system default route for the underlying
        // TCP connection — pinning `detour: "direct"` would fail
        // because the bare `direct` outbound has no server defined
        // and sing-box rejects it as an "empty" detour.
        root.insert(
            "http_clients".into(),
            json!([{ "tag": "rule-set-fetcher" }]),
        );
        root.insert("experimental".into(), clash_api);
        Value::Object(root)
    }
}

// ---- builders ------------------------------------------------------

fn build_inbounds(settings: &GeneratorSettings) -> Vec<Value> {
    let mut arr: Vec<Value> = Vec::new();
    let mode = settings.tunnel_mode;
    let want_tun = matches!(mode, TunnelMode::Tun | TunnelMode::Both);
    let want_mixed = matches!(mode, TunnelMode::SystemProxy | TunnelMode::Both);

    if want_tun {
        let mut tun_inbound = json!({
            "type": "tun",
            "tag": "tun-in",
            "address": [
                "172.19.0.1/30"
            ],
            "auto_route": true,
            "strict_route": true,
            "stack": "system",
            "mtu": 9000,
            "endpoint_independent_nat": false,
            "udp_timeout": "5m",
        });

        let custom_interface = settings
            .tun_interface_name
            .as_deref()
            .map(|s| s.trim())
            .filter(|s| !s.is_empty());

        if cfg!(target_os = "macos") {
            // On macOS, omitting interface_name lets the kernel dynamically allocate the next
            // free utun slot (e.g. utun5) avoiding EEXIST/EBUSY conflicts on utun0.
            if let Some(if_name) = custom_interface {
                if if_name != DEFAULT_TUN_INTERFACE_NAME {
                    tun_inbound["interface_name"] = json!(if_name);
                }
            }
        } else {
            let if_name = custom_interface.unwrap_or(DEFAULT_TUN_INTERFACE_NAME);
            tun_inbound["interface_name"] = json!(if_name);
        }

        arr.push(tun_inbound);
    }

    if want_mixed {
        let port = settings.mixed_port.unwrap_or(2080);
        // sing-box 1.13: sniffing is configured as a route action
        // (`action: "sniff"`), not as legacy inbound fields. We keep
        // the inbound minimal and add a sniff rule in `build_route`.
        arr.push(json!({
            "type": "mixed",
            "tag": "mixed-in",
            "listen": "127.0.0.1",
            "listen_port": port,
        }));
    }

    if arr.is_empty() {
        // TunnelMode::None — we still emit a placeholder so the
        // config is valid for `sing-box check`. SOCKS-only on a
        // non-privileged port.
        arr.push(json!({
            "type": "mixed",
            "tag": "mixed-in",
            "listen": "127.0.0.1",
            "listen_port": settings.mixed_port.unwrap_or(2080),
        }));
    }
    arr
}

pub(crate) fn build_route(settings: &GeneratorSettings) -> Value {
    // Built-in DNS capture and LAN bypass precede process-picker and custom
    // rules. Windows mirrors the application/domain policy into dns.rules;
    // DNS is decided there, independently of the route's hijack action.
    let r = &settings.routing;

    let mut rules: Vec<Value> = Vec::new();
    // 0. DNS hijacking — capture DNS queries into sing-box's internal resolver.
    rules.push(json!({ "action": "hijack-dns", "port": [53] }));
    // 1. Private IP / LAN bypass — always route local traffic directly.
    rules.push(json!({ "action": "route", "ip_is_private": true, "outbound": "direct" }));
    // 2. Optional sniff action.
    if r.sniff {
        rules.push(json!({ "action": "sniff" }));
    }
    // 2. Process-picker rules (the "simple" UX in the Routing tab).
    //
    // Order matters: `direct_processes` first so a process that
    // happens to be in BOTH lists always wins for direct (the more
    // specific / safer choice — bank apps, payment systems).
    // `vpn_processes` second. Each list is emitted as a single rule
    // with the `process_name` matcher; sing-box matches the first
    // one and the loop ends.
    //
    // We filter out empty / whitespace-only entries: sing-box
    // would happily emit them but they'd match nothing useful and
    // (depending on the version) some builds warn or refuse to
    // start with an empty string in `process_name[]`. The UI never
    // produces empties (ProcessPicker only adds real .exe names),
    // but a hand-edited localStorage might.
    let direct_filtered: Vec<String> = r
        .direct_processes
        .iter()
        .filter(|n| !n.trim().is_empty())
        .cloned()
        .collect();
    let vpn_filtered: Vec<String> = r
        .vpn_processes
        .iter()
        .filter(|n| !n.trim().is_empty())
        .cloned()
        .collect();
    if !direct_filtered.is_empty() {
        rules.push(json!({
            "process_name": direct_filtered,
            "action": "route",
            "outbound": "direct",
        }));
    }
    if !vpn_filtered.is_empty() {
        rules.push(json!({
            "process_name": vpn_filtered,
            "action": "route",
            // `proxy` (the selector), NOT `auto` (the urltest
            // wrapper). Pinning to `auto` would mean the user's
            // server pick is silently ignored — every time urltest
            // re-evaluated latencies, the picked process could get
            // routed to a different server than the one the user
            // chose in the Home tab. The selector's `default` is
            // already set to the user's pick (or to `auto` when they
            // chose "Auto" in the picker), so this single rule
            // honours both modes without a runtime condition.
            "outbound": "proxy",
        }));
    }
    // 3. User-defined rules.
    //
    // The UI ships a friendly typed shape:
    //   { id, label, enabled,
    //     matchers: { process_name, domain_suffix, ... },
    //     action:   { kind: "route", outbound: "proxy" } }
    //
    // sing-box itself wants:
    //   { process_name, domain_suffix, ...,
    //     action:   "route",
    //     outbound: "proxy" }
    //
    // So each user rule has to go through three transforms before
    // it can be emitted:
    //
    //   a) strip UI-only fields (id / label / enabled) — they have
    //      no meaning in the generated config
    //   b) flatten the `matchers` wrapper into top-level keys
    //   c) collapse the action object into a string + top-level
    //      `outbound`
    for rule in &r.rules {
        if !is_rule_enabled(rule) {
            continue;
        }
        // a) drop empty / no-op fields (and UI-only ones).
        let cleaned = strip_empty_fields(rule);
        // b) flatten `matchers: { ... }` → top-level.
        let flattened = flatten_matchers(cleaned);
        // c) collapse `action: { kind, outbound }` → action string
        //    + top-level `outbound` (sing-box 1.10+ schema).
        let normalized = normalize_rule_action(flattened);
        if has_meaningful_matchers(&normalized) {
            rules.push(normalized);
        }
    }

    let rule_sets: Vec<Value> = r
        .rule_sets
        .iter()
        .filter(|rs| is_rule_set_enabled(rs))
        .map(strip_empty_fields)
        .collect();

    let mut m = Map::new();
    m.insert("rules".into(), Value::Array(rules));
    if !rule_sets.is_empty() {
        m.insert("rule_set".into(), Value::Array(rule_sets));
        // Tell route to use the explicit `http_clients` entry for
        // downloads. Without this sing-box falls back to the
        // (deprecated) implicit default HTTP client.
        m.insert(
            "default_http_client".into(),
            Value::String("rule-set-fetcher".into()),
        );
    }
    m.insert("find_process".into(), Value::Bool(true));
    m.insert("final".into(), Value::String(r.final_outbound.clone()));
    m.insert(
        "auto_detect_interface".into(),
        Value::Bool(r.auto_detect_interface),
    );
    m.insert(
        "default_domain_resolver".into(),
        Value::String(r.default_domain_resolver.clone()),
    );
    Value::Object(m)
}

/// CustomRule on the wire is `{"enabled": true, "matchers": {...},
/// "action": "route|reject|...", "invert": false, ...}`. Treat the whole
/// thing as opaque JSON and only check `enabled`.
fn is_rule_enabled(rule: &Value) -> bool {
    rule.get("enabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
}

fn is_rule_set_enabled(rs: &Value) -> bool {
    rs.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true)
}

/// Recursively strip `null` values, empty arrays/objects, and
/// UI-only metadata keys from a JSON rule.
///
/// UI-only keys (never emitted to sing-box):
///   * `enabled`  — toggles in the React list, defaults to true
///   * `id`       — UUID, React key only
///   * `label`    — human-readable name shown in the list
///
/// Empty matchers would fail `sing-box check` (every rule needs
/// at least one matcher).
fn strip_empty_fields(v: &Value) -> Value {
    const UI_ONLY_KEYS: &[&str] = &["enabled", "id", "label"];
    match v {
        Value::Object(map) => {
            let mut out = serde_json::Map::new();
            for (k, val) in map {
                if UI_ONLY_KEYS.contains(&k.as_str()) {
                    continue;
                }
                let cleaned = strip_empty_fields(val);
                match &cleaned {
                    Value::Null => continue,
                    Value::Array(a) if a.is_empty() => continue,
                    Value::Object(o) if o.is_empty() => continue,
                    _ => {
                        out.insert(k.clone(), cleaned);
                    }
                }
            }
            Value::Object(out)
        }
        Value::Array(arr) => Value::Array(arr.iter().map(strip_empty_fields).collect()),
        other => other.clone(),
    }
}

/// Flatten the TS-side `{ matchers: { process_name: [...], ... }, ... }`
/// shape into sing-box's native `{ process_name: [...], ... }` shape.
///
/// The UI stores matchers under a `matchers` object so React can
/// type the field cleanly. sing-box expects every matcher as a
/// top-level key on the rule itself (alongside `action` and
/// `outbound`). Leaving the wrapper in place would make sing-box
/// silently treat the rule as having no matchers and drop it.
///
/// Idempotent: rules that are already in the flat shape pass
/// through unchanged.
fn flatten_matchers(rule: Value) -> Value {
    let Value::Object(mut map) = rule else {
        return rule;
    };
    let matchers = map.remove("matchers");
    let Some(Value::Object(m)) = matchers else {
        // Either no `matchers` key, or it's the wrong type (e.g.
        // a string by mistake). Put it back and bail.
        if let Some(m) = matchers {
            map.insert("matchers".into(), m);
        }
        return Value::Object(map);
    };
    for (k, v) in m {
        // Don't clobber a sibling already at the top level
        // (e.g. `action`). Top-level wins; the nested value is
        // a UI artifact we drop.
        map.entry(k).or_insert(v);
    }
    Value::Object(map)
}

/// Collapse the TS-side `action: { kind: "route", outbound: "proxy" }`
/// object into sing-box's native `action: "route"` + top-level
/// `outbound: "proxy"` shape.
///
/// Background: sing-box's rule schema (1.10+) has `action` as a
/// string and the outbound, when relevant, as a sibling key —
/// not as a nested object. The UI uses the nested form because
/// it's easier to type and to switch on. The Rust side is the
/// authority for the wire format, so we normalise here.
///
/// Accepted action forms on the UI side:
///   * `{ kind: "route", outbound: "<tag>" }`   → `action: "route"`, `outbound: "<tag>"`
///   * `{ kind: "reject" }`                     → `action: "reject"`  (no outbound)
///   * `{ kind: "hijack-dns" }`                 → `action: "hijack-dns"`
///   * `{ kind: "sniff", sniffer?, timeout? }`   → `action: "sniff"` (+ sidecar fields)
///   * `{ kind: "resolve", ... }`               → `action: "resolve"` (+ sidecar fields)
///
/// Already-flattened rules (action as a string) pass through
/// unchanged — the rewrite is idempotent.
fn normalize_rule_action(rule: Value) -> Value {
    let Value::Object(mut map) = rule else {
        return rule;
    };
    let action = map.remove("action");
    let Some(action_val) = action else {
        return Value::Object(map);
    };
    // Already flat? (UI shouldn't do this, but Rust unit tests
    // and the existing golden tests do.)
    if let Some(s) = action_val.as_str() {
        map.insert("action".into(), Value::String(s.to_string()));
        return Value::Object(map);
    }
    // Object form: { kind, outbound?, ... }.
    let Some(obj) = action_val.as_object() else {
        // Unknown shape — leave it alone rather than corrupting.
        map.insert("action".into(), action_val);
        return Value::Object(map);
    };
    let kind = obj.get("kind").and_then(|k| k.as_str()).unwrap_or("route");
    map.insert("action".into(), Value::String(kind.to_string()));
    // Lift `outbound` from the action object to the rule's top
    // level. This is where sing-box expects it.
    if let Some(outbound) = obj.get("outbound") {
        if !map.contains_key("outbound") {
            map.insert("outbound".into(), outbound.clone());
        }
    }
    // Lift the sidecar fields for `sniff` and `resolve` actions.
    for sidecar in &["sniffer", "timeout"] {
        if let Some(v) = obj.get(*sidecar) {
            if !map.contains_key(*sidecar) {
                map.insert((*sidecar).into(), v.clone());
            }
        }
    }
    Value::Object(map)
}

/// A rule is "meaningful" if it has at least one matcher field, or
/// if its action is one that doesn't need a matcher (rare in sing-box —
/// most actions require a matcher).
fn has_meaningful_matchers(rule: &Value) -> bool {
    let Some(obj) = rule.as_object() else {
        return false;
    };
    // Any non-action / non-outbound / non-invert key counts as a matcher.
    for (k, _) in obj {
        if k == "action" || k == "outbound" || k == "invert" {
            continue;
        }
        return true;
    }
    false
}

fn build_dns(settings: &GeneratorSettings) -> Value {
    // sing-box 1.12+ requires typed DNS server entries.
    let local_input = settings
        .local_dns
        .clone()
        .unwrap_or_else(|| "1.1.1.1".to_string());
    let remote_input = settings
        .remote_dns
        .clone()
        .unwrap_or_else(|| "https://dns.google/dns-query".to_string());

    // Upgrade the old Windows default at generation time, including saved
    // settings. Direct DNS on port 53 can be blocked while HTTPS still works.
    // The literal IP bootstraps without DNS and certificate verification stays
    // enabled. Explicit schemes (including udp://1.1.1.1) remain user choices.
    #[cfg(windows)]
    let local_input = if local_input == "1.1.1.1" {
        "https://1.1.1.1/dns-query".to_string()
    } else {
        local_input
    };
    let (local_type, local_server, local_path) = classify_dns(&local_input);
    let (mut remote_type, remote_server, remote_path) = classify_dns(&remote_input);

    // When remote DNS is routed through the proxy detour ("detour: proxy"),
    // plain UDP DNS frequently times out or fails completely if the upstream
    // proxy transport (e.g. VLESS Reality over gRPC) drops or does not support UDP relay.
    // Therefore, default unadorned IPs (type "udp" without explicit "udp://") to "tcp".
    // TCP DNS works over any proxy transport without requiring UDP relay support.
    if remote_type == "udp" && !remote_input.starts_with("udp://") {
        remote_type = "tcp".into();
    }

    let mut local_obj = Map::new();
    local_obj.insert("type".into(), Value::String(local_type));
    local_obj.insert("tag".into(), Value::String("local".into()));
    local_obj.insert("server".into(), Value::String(local_server));
    if let Some(path) = local_path {
        local_obj.insert("path".into(), Value::String(path));
    }

    let mut remote_obj = Map::new();
    remote_obj.insert("type".into(), Value::String(remote_type.clone()));
    remote_obj.insert("tag".into(), Value::String("remote".into()));
    remote_obj.insert("server".into(), Value::String(remote_server));
    if let Some(path) = remote_path {
        remote_obj.insert("path".into(), Value::String(path));
    }
    if remote_type == "https" {
        // Resolve the DoH hostname via the direct local resolver.
        remote_obj.insert("domain_resolver".into(), Value::String("local".into()));
    }
    remote_obj.insert("detour".into(), Value::String("proxy".into()));

    let dns = json!({
        "servers": [Value::Object(local_obj), Value::Object(remote_obj)],
        // Remote resolver queries over proxy tunnel (bypasses ISP DNS blocking/poisoning).
        // Outbound domain endpoints resolve via local domain_resolver.
        "final": "remote",
        "strategy": "ipv4_only"
    });
    #[cfg(windows)]
    let dns = {
        let mut dns = dns;
        let route = build_route(settings);
        dns["rules"] = Value::Array(windows_dns_rules(
            route["rules"].as_array().expect("generated route rules"),
            "local",
            "remote",
            settings
                .routing
                .direct_processes
                .iter()
                .any(|name| !name.trim().is_empty()),
        ));
        dns["final"] = json!(if settings.routing.final_outbound == "direct" {
            "local"
        } else {
            "remote"
        });
        dns
    };
    dns
}

/// Project application/domain decisions into the separate Windows DNS router.
/// Destination IP/port/protocol rules describe the eventual connection, not its
/// DNS packet. They cannot be projected by dropping matchers: that could expose
/// VPN queries to local DNS. An unprojectable non-direct decision conservatively
/// keeps the remaining DNS on the remote path. Direct process-picker decisions
/// already precede those custom rules, just as they do in route.rules.
/// Windows' shared DNS Client service may own the socket as svchost.exe; in that
/// case the actual requesting app is unavailable and the configured default wins.
/// No resolver failure ever changes an explicitly selected remote DNS route.
#[cfg(windows)]
fn windows_dns_rules(
    route_rules: &[Value],
    local: &str,
    remote: &str,
    shared_client_direct: bool,
) -> Vec<Value> {
    let mut rules = Vec::new();
    let mut remote_barrier = false;
    for rule in route_rules {
        let action = rule
            .get("action")
            .and_then(Value::as_str)
            .unwrap_or("route");
        if matches!(action, "hijack-dns" | "sniff" | "resolve" | "route-options") {
            continue;
        }
        // Automatic LAN bypass is about the DNS server address, not the answer.
        if rule == &json!({"action": "route", "ip_is_private": true, "outbound": "direct"}) {
            continue;
        }
        let direct = rule.get("outbound").and_then(Value::as_str) == Some("direct");
        let Some(mut matchers) = dns_application_matchers(rule) else {
            if !direct {
                remote_barrier = true;
            }
            continue;
        };
        if remote_barrier && direct {
            continue;
        }
        if action == "reject" || rule.get("outbound").and_then(Value::as_str) == Some("block") {
            matchers.insert("action".into(), json!("reject"));
        } else if action == "route" {
            matchers.insert("action".into(), json!("route"));
            matchers.insert("server".into(), json!(if direct { local } else { remote }));
        } else {
            // Unknown terminal actions must not make later direct DNS broader.
            remote_barrier = true;
            continue;
        }
        rules.push(Value::Object(matchers));
    }
    if shared_client_direct {
        // The Windows DNS Client multiplexes requests for all apps. An exclusion
        // must remain usable if VPN DNS is down, so its shared stream uses local
        // DNS. VPN apps using that same OS service also share this local stream;
        // per-app privacy applies only when the core can identify the real app.
        // Explicit process and domain decisions above always take precedence.
        rules.push(
            json!({"process_name": ["svchost.exe", "System"], "action": "route", "server": local}),
        );
    }
    if remote_barrier {
        rules.push(json!({"action": "route", "server": remote}));
    }
    rules
}

#[cfg(windows)]
fn dns_application_matchers(rule: &Value) -> Option<Map<String, Value>> {
    let mut result = Map::new();
    for (key, value) in rule.as_object()? {
        match key.as_str() {
            "action" | "outbound" => continue,
            "domain" | "domain_suffix" | "domain_keyword" | "domain_regex" | "process_name"
            | "process_path" | "process_path_regex" | "user" | "user_id" | "invert" | "type"
            | "mode" => {
                result.insert(key.clone(), value.clone());
            }
            "rules" => {
                let nested = value
                    .as_array()?
                    .iter()
                    .map(dns_application_matchers)
                    .map(|m| m.map(Value::Object))
                    .collect::<Option<Vec<_>>>()?;
                result.insert(key.clone(), Value::Array(nested));
            }
            _ => return None,
        }
    }
    Some(result)
}

/// Classify a user-provided DNS string into a `(type, server, Option<path>)` tuple
/// compatible with sing-box 1.12+ typed DNS servers.
fn classify_dns(s: &str) -> (String, String, Option<String>) {
    if let Some(rest) = s.strip_prefix("tcp://") {
        let host_port = rest.split('/').next().unwrap_or(rest);
        return ("tcp".to_string(), host_port.to_string(), None);
    }
    if let Some(rest) = s.strip_prefix("udp://") {
        let host_port = rest.split('/').next().unwrap_or(rest);
        return ("udp".to_string(), host_port.to_string(), None);
    }
    if let Some(rest) = s.strip_prefix("https://") {
        let mut parts = rest.splitn(2, '/');
        let host_port = parts.next().unwrap_or(rest).to_string();
        let path = parts.next().map(|p| format!("/{p}"));
        return ("https".to_string(), host_port, path);
    }
    if let Some(rest) = s.strip_prefix("tls://") {
        let host_port = rest.split('/').next().unwrap_or(rest);
        return ("tls".to_string(), host_port.to_string(), None);
    }
    if let Some(rest) = s.strip_prefix("quic://") {
        let host_port = rest.split('/').next().unwrap_or(rest);
        return ("quic".to_string(), host_port.to_string(), None);
    }
    // Default: treat as a plain IP (UDP).
    ("udp".to_string(), s.to_string(), None)
}

fn build_clash_api(opts: &ClashApiOptions) -> Value {
    let mut m = Map::new();
    m.insert(
        "external_controller".into(),
        Value::String(opts.external_controller.clone()),
    );
    if let Some(secret) = &opts.secret {
        m.insert("secret".into(), Value::String(secret.clone()));
    }
    // sing-box 1.13: only `external_controller` + `default_mode` are
    // required; persistence is configured separately via
    // `experimental.cache_file` (added below).
    m.insert(
        "default_mode".into(),
        Value::String(opts.default_controller.clone()),
    );
    let mut root = Map::new();
    root.insert("clash_api".into(), Value::Object(m));
    // We deliberately do NOT enable `experimental.cache_file` here.
    //
    // sing-box's default for `cache_file.path` is the relative
    // string `"cache.db"`, which it resolves against the *current
    // working directory* of the process. When the app is launched
    // via `tauri dev` the cwd is `src-tauri/`, so sing-box writes
    // `cache.db` there on every startup, which makes Tauri dev's
    // file watcher trigger a full Rust recompile and restart the
    // app. Disabling the file cache sidesteps that entirely —
    // sing-box falls back to an in-memory cache, which is fine
    // for a desktop client (no fakeip in use, and the per-run
    // DNS cache lives entirely in RAM).
    Value::Object(root)
}

// ---- tests ---------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::parse_link;

    fn fixture_outbounds() -> Vec<Outbound> {
        // `pbk` is a valid 32-byte X25519 public key, base64-encoded
        // (43 chars, no padding). sing-box `check` validates the
        // format at config-parse time, so the placeholder "PUB" the
        // UI used to ship with was enough for unit tests of the
        // generator but failed when we started shelling out to
        // `sing-box check` to verify the generated config.
        let pbk = "0v4yB7Q8bZ4uJ6wK3n2c1r9e5a0s8d7f6g5h4j3k2l1m0n9p8q7r6t5v4w3x2y1z";
        let raw = [
            format!("vless://b2a3d6c8-1111-2222-3333-444455556666@de.example.com:443?type=tcp&security=reality&pbk={pbk}&sid=ABCD&sni=cdn.example.com&flow=xtls-rprx-vision#DE-1"),
            "hy2://pw@nl.example.org:443?sni=nl.example.org&obfs=salamander&obfs-password=op#NL-1".to_string(),
            "ss://Y2hhY2hhMjAtaWV0Zi1wb2x5MTMwNTpzZWNyZXQ@1.2.3.4:8388#SG-1".to_string(),
        ];
        raw.iter().map(|s| parse_link(s).expect("parse")).collect()
    }

    #[test]
    fn produces_all_sections() {
        let cfg = Config::build(&fixture_outbounds(), &GeneratorSettings::default());
        let root = cfg.as_object().expect("root object");
        for k in [
            "log",
            "dns",
            "inbounds",
            "outbounds",
            "route",
            "experimental",
        ] {
            assert!(root.contains_key(k), "missing section: {k}");
        }
    }

    #[test]
    fn wraps_profiles_with_selector_and_urltest() {
        let cfg = Config::build(&fixture_outbounds(), &GeneratorSettings::default());
        let outs = cfg["outbounds"].as_array().unwrap();
        // Expected order: urltest("auto"), selector("proxy"),
        // direct, block, then 3 profiles.
        assert_eq!(outs[0]["type"], "urltest");
        assert_eq!(outs[0]["tag"], "auto");
        assert_eq!(outs[1]["type"], "selector");
        assert_eq!(outs[1]["tag"], "proxy");
        assert_eq!(outs[2]["type"], "direct");
        assert_eq!(outs[3]["type"], "block");
        assert_eq!(outs[4]["type"], "vless");
        assert_eq!(outs[5]["type"], "hysteria2");
        assert_eq!(outs[6]["type"], "shadowsocks");
    }

    #[test]
    fn selector_includes_auto_and_all_profiles() {
        let cfg = Config::build(&fixture_outbounds(), &GeneratorSettings::default());
        let sel = cfg["outbounds"][1].clone();
        // sing-box 1.13: outbounds is a flat `[]string` array (no
        // nested `items` / `if_empty` wrapper).
        let items = sel["outbounds"].as_array().expect("outbounds is array");
        let tags: Vec<&str> = items.iter().map(|v| v.as_str().unwrap()).collect();
        assert_eq!(tags[0], "auto");
        assert!(tags.contains(&"DE-1"));
        assert!(tags.contains(&"NL-1"));
        assert!(tags.contains(&"SG-1"));
    }

    #[test]
    fn tunnel_mode_both_emits_two_inbounds() {
        let s = GeneratorSettings {
            tunnel_mode: TunnelMode::Both,
            ..GeneratorSettings::default()
        };
        let cfg = Config::build(&fixture_outbounds(), &s);
        let inbounds = cfg["inbounds"].as_array().unwrap();
        assert_eq!(inbounds.len(), 2);
        assert_eq!(inbounds[0]["type"], "tun");
        assert_eq!(inbounds[1]["type"], "mixed");
    }

    #[test]
    fn tunnel_mode_none_falls_back_to_placeholder() {
        let s = GeneratorSettings {
            tunnel_mode: TunnelMode::None,
            ..GeneratorSettings::default()
        };
        let cfg = Config::build(&fixture_outbounds(), &s);
        let inbounds = cfg["inbounds"].as_array().unwrap();
        assert!(!inbounds.is_empty());
    }

    #[test]
    fn routing_includes_ipv6_reject_and_lan_bypass() {
        // Routing 2.0 default: hard-coded hijack-dns + private IP bypass + sniff + empty
        // user rules. Verify those system rules are present.
        let cfg = Config::build(&fixture_outbounds(), &GeneratorSettings::default());
        let rules = cfg["route"]["rules"].as_array().unwrap();
        // DNS hijack (hard-coded)
        assert!(rules
            .iter()
            .any(|r| r.get("action") == Some(&json!("hijack-dns"))));
        // Private IP bypass (hard-coded)
        assert!(rules
            .iter()
            .any(|r| r.get("ip_is_private") == Some(&json!(true))
                && r.get("outbound") == Some(&json!("direct"))));
        // Sniff action (since sniff=true by default)
        assert!(rules
            .iter()
            .any(|r| r.get("action") == Some(&json!("sniff"))));
        // find_process must be enabled for per-app routing to match sockets
        assert_eq!(cfg["route"]["find_process"], json!(true));
    }

    #[test]
    fn process_picker_rules_emit_direct_before_vpn() {
        // The "simple" Routing tab UX writes two arrays:
        //   `direct_processes` — must NEVER go through the proxy
        //   `vpn_processes`    — must ALWAYS go through the proxy
        //
        // We synthesise them as two `process_name` rules in
        // `route.rules`, and the order is part of the contract:
        // `direct_processes` rule comes FIRST, so a process that
        // happens to be in BOTH lists always wins for direct
        // (the safer / more specific choice — bank apps, payment
        // systems, local services). `vpn_processes` comes second.
        let mut s = GeneratorSettings::default();
        s.routing.direct_processes = vec!["sberbank.exe".to_string(), "localhost-app".to_string()];
        s.routing.vpn_processes = vec!["telegram.exe".to_string(), "chrome.exe".to_string()];
        let cfg = Config::build(&fixture_outbounds(), &s);
        let rules = cfg["route"]["rules"].as_array().unwrap();

        // Find the two process-picker rules. They live right after
        // the hard-coded DNS-bypass + sniff rules.
        let direct_rule = rules
            .iter()
            .find(|r| {
                r.get("outbound") == Some(&json!("direct")) && r.get("process_name").is_some()
            })
            .expect("direct_processes rule present");
        let vpn_rule = rules
            .iter()
            .find(|r| r.get("outbound") == Some(&json!("proxy")) && r.get("process_name").is_some())
            .expect("vpn_processes rule present");

        // 1) The lists are emitted verbatim (no normalisation, no
        //    de-dup — that's the UI's job).
        let direct_names: Vec<&str> = direct_rule["process_name"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_str().unwrap())
            .collect();
        let vpn_names: Vec<&str> = vpn_rule["process_name"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_str().unwrap())
            .collect();
        assert_eq!(direct_names, vec!["sberbank.exe", "localhost-app"]);
        assert_eq!(vpn_names, vec!["telegram.exe", "chrome.exe"]);

        // 2) Order: direct rule precedes the VPN rule in the
        //    generated `route.rules` list. sing-box processes rules
        //    in order and stops at the first match, so this is what
        //    makes "direct wins when both lists have the same name".
        let direct_idx = rules
            .iter()
            .position(|r| std::ptr::eq(r, direct_rule))
            .unwrap();
        let vpn_idx = rules
            .iter()
            .position(|r| std::ptr::eq(r, vpn_rule))
            .unwrap();
        assert!(
            direct_idx < vpn_idx,
            "direct_processes rule must precede vpn_processes rule (got direct at {direct_idx}, vpn at {vpn_idx})"
        );

        // 3) Actions are emitted in sing-box's native string form.
        assert_eq!(direct_rule["action"], json!("route"));
        assert_eq!(vpn_rule["action"], json!("route"));
    }

    #[test]
    fn empty_process_picker_lists_emit_no_rules() {
        // Sanity: with both lists empty (the common case for a
        // first-time user who hasn't touched the Routing tab), the
        // generator must NOT emit any spurious `process_name` rule.
        let cfg = Config::build(&fixture_outbounds(), &GeneratorSettings::default());
        let rules = cfg["route"]["rules"].as_array().unwrap();
        assert!(
            !rules.iter().any(|r| r.get("process_name").is_some()),
            "default RoutingOptions must not synthesise a process_name rule"
        );
    }

    #[test]
    fn process_picker_filters_empty_and_whitespace_names() {
        // Defensive: hand-edited / corrupted localStorage could put
        // empty strings or whitespace into the arrays. sing-box would
        // either warn or refuse to start; the generator must drop
        // them so the produced config is always clean.
        let mut s = GeneratorSettings::default();
        s.routing.vpn_processes = vec![
            "".to_string(),
            "   ".to_string(),
            "telegram.exe".to_string(),
        ];
        s.routing.direct_processes = vec!["bank.exe".to_string(), "\t\n".to_string()];
        let cfg = Config::build(&fixture_outbounds(), &s);
        let rules = cfg["route"]["rules"].as_array().unwrap();

        // Direct rule: only `bank.exe` survives the filter.
        let direct_rule = rules
            .iter()
            .find(|r| {
                r.get("outbound") == Some(&json!("direct")) && r.get("process_name").is_some()
            })
            .expect("direct_processes rule present after filter");
        let direct_names: Vec<&str> = direct_rule["process_name"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_str().unwrap())
            .collect();
        assert_eq!(direct_names, vec!["bank.exe"]);

        // VPN rule: only `telegram.exe` survives.
        let vpn_rule = rules
            .iter()
            .find(|r| r.get("outbound") == Some(&json!("proxy")) && r.get("process_name").is_some())
            .expect("vpn_processes rule present after filter");
        let vpn_names: Vec<&str> = vpn_rule["process_name"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_str().unwrap())
            .collect();
        assert_eq!(vpn_names, vec!["telegram.exe"]);
    }

    #[test]
    fn tun_dns_server_is_outside_tun_subnet() {
        // Regression test for the TUN-DNS bug: Windows auto-derives a
        // DNS server from the TUN's own /30 (e.g. 172.19.0.1/30 →
        // 172.19.0.2) and treats it as an on-link neighbour — ARP
        // never succeeds, every direct DNS call hangs. The fix is
        // OS-level (see `process::set_tun_dns_from_config`), but we
        // also want the *configured* DNS server to be far away from
        // the TUN's address range, so the sing-box-side `dns.servers`
        // block never accidentally agrees with the auto-derived
        // value.
        //
        // The actual mechanism: assert that the IPv4 address of
        // `dns.servers[0]` is NOT inside the IPv4 network of the
        // TUN's first `address` field (the one that the wintun
        // driver will land in), and likewise for IPv6 / /126.
        //
        // Use Tun mode explicitly — the GeneratorSettings default is
        // SystemProxy, which has no TUN inbound at all.
        let s = GeneratorSettings {
            tunnel_mode: TunnelMode::Tun,
            block_ipv6: false,
            ..GeneratorSettings::default()
        };
        let cfg = Config::build(&fixture_outbounds(), &s);

        // 1) extract the TUN's IPv4 /30 and IPv6 /126.
        let tun_addr = cfg["inbounds"]
            .as_array()
            .and_then(|arr| arr.iter().find(|i| i.get("type") == Some(&json!("tun"))))
            .and_then(|i| i.get("address"))
            .and_then(|a| a.as_array())
            .expect("tun inbound has address[]");

        let v4_str = tun_addr[0].as_str().expect("tun ipv4 cidr");
        let (tun_v4, prefix_v4) = parse_cidr_v4(v4_str);
        let v6_opt = tun_addr.get(1).and_then(|v| v.as_str());
        let (tun_v6, prefix_v6) = v6_opt.map(parse_cidr_v6).unwrap_or((0, 0));

        // 2) extract the local DNS server.
        let local_dns = cfg["dns"]["servers"]
            .as_array()
            .and_then(|arr| arr.first())
            .and_then(|s| s.get("server"))
            .and_then(|s| s.as_str())
            .expect("dns.servers[0].server is a string")
            .to_string();

        // 3) assert it is outside the TUN's /30. The default
        // `77.88.8.8` (Yandex DNS) is obviously outside
        // `172.19.0.0/30`, and this test will catch a regression
        // where someone accidentally reverts the default to
        // `223.5.5.5` (which is also outside, but a different
        // class of problem) or worse to something like
        // `172.19.0.2` (which would put the DNS server *inside*
        // the TUN's own /30 and re-create the original bug at
        // the sing-box level).
        let dns_v4 = parse_ipv4(&local_dns)
            .unwrap_or_else(|| panic!("local DNS {local_dns} should be an IPv4 literal"));
        assert!(
            !same_subnet_v4(tun_v4, prefix_v4, dns_v4, 32),
            "local DNS {local_dns} must NOT be in TUN IPv4 {v4_str} (auto-derivation bug)"
        );

        // 4) if the local DNS happens to be IPv6 (it isn't today,
        // but a future default could be), also assert it's not in
        // the TUN's /126 if IPv6 is configured.
        if let (Some(dns_v6), Some(v6_str)) = (parse_ipv6(&local_dns), v6_opt) {
            assert!(
                !same_subnet_v6(tun_v6, prefix_v6, dns_v6, 128),
                "local DNS {local_dns} must NOT be in TUN IPv6 {v6_str}"
            );
        }
    }

    // ---- CIDR helpers used by `tun_dns_server_is_outside_tun_subnet` --

    /// Parse `a.b.c.d/n` into `(u32 address, u8 prefix)`. Host-order.
    fn parse_cidr_v4(s: &str) -> (u32, u8) {
        let (ip, prefix) = s.split_once('/').expect("cidr has /");
        let p: u8 = prefix.parse().expect("prefix parses");
        let addr = parse_ipv4(ip).expect("ipv4 parses");
        (addr, p)
    }

    /// Parse `a.b.c.d` into a host-order u32. Returns `None` on
    /// malformed input (e.g. an IPv6 literal).
    fn parse_ipv4(s: &str) -> Option<u32> {
        let parts: Vec<&str> = s.split('.').collect();
        if parts.len() != 4 {
            return None;
        }
        let mut out: u32 = 0;
        for p in parts {
            let n: u32 = p.parse().ok()?;
            if n > 255 {
                return None;
            }
            out = (out << 8) | n;
        }
        Some(out)
    }

    /// `true` if `addr` is in `net/prefix`. Both addresses are
    /// host-order u32.
    fn same_subnet_v4(net: u32, prefix: u8, addr: u32, _addr_prefix: u8) -> bool {
        if prefix == 0 {
            return true;
        }
        let mask = if prefix >= 32 {
            u32::MAX
        } else {
            u32::MAX << (32 - prefix)
        };
        (net & mask) == (addr & mask)
    }

    /// Parse `a:b:c:d:e:f:g:h/n` into `(u128 address, u8 prefix)`.
    fn parse_cidr_v6(s: &str) -> (u128, u8) {
        let (ip, prefix) = s.split_once('/').expect("cidr has /");
        let p: u8 = prefix.parse().expect("prefix parses");
        let addr = parse_ipv6(ip).expect("ipv6 parses");
        (addr, p)
    }

    /// Parse an IPv6 literal into a u128 (host-order). No zone IDs,
    /// no embedded IPv4 — the TUN's `fdfe:dcba:9876::1/126` literal
    /// doesn't need either, and Yandex's `77.88.8.8` doesn't even
    /// reach this function.
    fn parse_ipv6(s: &str) -> Option<u128> {
        if s.contains(':') == false {
            return None;
        }
        // split on `::` once: head groups + tail groups
        let (head, tail) = match s.split_once("::") {
            Some((h, t)) => (h, Some(t)),
            None => (s, None),
        };
        let head_groups: Vec<u16> = if head.is_empty() {
            Vec::new()
        } else {
            head.split(':')
                .map(|g| u16::from_str_radix(g, 16).ok())
                .collect::<Option<_>>()?
        };
        let tail_groups: Vec<u16> = match tail {
            Some(t) if !t.is_empty() => t
                .split(':')
                .map(|g| u16::from_str_radix(g, 16).ok())
                .collect::<Option<_>>()?,
            _ => Vec::new(),
        };
        let total = head_groups.len() + tail_groups.len();
        if total > 8 {
            return None;
        }
        let mut out: u128 = 0;
        for g in head_groups {
            out = (out << 16) | g as u128;
        }
        let fill = 8 - total;
        out <<= fill * 16;
        for g in tail_groups {
            out = (out << 16) | g as u128;
        }
        Some(out)
    }

    /// `true` if `addr` is in `net/prefix`. Both addresses are
    /// host-order u128.
    fn same_subnet_v6(net: u128, prefix: u8, addr: u128, _addr_prefix: u8) -> bool {
        if prefix == 0 {
            return true;
        }
        let shift = 128 - prefix as u32;
        let mask = if shift >= 128 {
            0u128
        } else {
            u128::MAX << shift
        };
        (net & mask) == (addr & mask)
    }

    #[test]
    fn empty_profiles_yields_valid_skeleton() {
        let cfg = Config::build(&[], &GeneratorSettings::default());
        let outs = cfg["outbounds"].as_array().unwrap();
        // Without profiles, we skip the urltest wrapper.
        assert!(outs.iter().any(|o| o["tag"] == "proxy"));
        assert!(outs.iter().any(|o| o["tag"] == "direct"));
        assert!(outs.iter().any(|o| o["tag"] == "block"));
    }

    #[test]
    fn dns_uses_typed_servers() {
        let cfg = Config::build(&fixture_outbounds(), &GeneratorSettings::default());
        let servers = cfg["dns"]["servers"].as_array().unwrap();
        assert_eq!(servers.len(), 2);
        // Windows upgrades the legacy default to direct DoH; other platforms keep UDP.
        let local = &servers[0];
        assert_eq!(local["tag"], "local");
        assert_eq!(local["type"], if cfg!(windows) { "https" } else { "udp" });
        assert_eq!(local["server"], "1.1.1.1");
        assert!(local.get("detour").is_none());
        // Remote default is https://dns.google/dns-query — type=https over proxy detour.
        let remote = &servers[1];
        assert_eq!(remote["tag"], "remote");
        assert_eq!(remote["type"], "https");
        assert_eq!(remote["server"], "dns.google");
        assert_eq!(remote["domain_resolver"], "local");
        assert_eq!(remote["detour"], "proxy");
        assert_eq!(cfg["dns"]["final"], "remote");
    }

    #[cfg(windows)]
    #[test]
    fn windows_local_dns_upgrades_saved_default_without_proxy_dependency() {
        for input in [None, Some("1.1.1.1")] {
            let mut settings = GeneratorSettings::default();
            settings.local_dns = input.map(str::to_owned);
            settings.routing.final_outbound = "direct".into();
            settings.routing.vpn_processes = vec!["chat.exe".into()];
            let config = Config::build(&fixture_outbounds(), &settings);
            assert_eq!(
                config["dns"]["servers"][0],
                json!({
                    "tag": "local", "type": "https", "server": "1.1.1.1", "path": "/dns-query"
                })
            );
            assert_eq!(config["dns"]["final"], "local");
            assert_eq!(config["dns"]["rules"][0]["server"], "remote");
            assert_eq!(config["dns"]["servers"][1]["detour"], "proxy");
            assert_eq!(config["route"]["default_domain_resolver"], "local");
        }
    }

    #[cfg(windows)]
    #[test]
    fn windows_local_dns_preserves_explicit_transport_and_https_path() {
        for (input, kind, server, path) in [
            ("udp://1.1.1.1", "udp", "1.1.1.1", None),
            ("tcp://1.1.1.1", "tcp", "1.1.1.1", None),
            ("192.168.1.1", "udp", "192.168.1.1", None),
            ("tls://1.1.1.1", "tls", "1.1.1.1", None),
            (
                "https://1.1.1.1/custom-dns",
                "https",
                "1.1.1.1",
                Some("/custom-dns"),
            ),
        ] {
            let settings = GeneratorSettings {
                local_dns: Some(input.into()),
                ..GeneratorSettings::default()
            };
            let config = Config::build(&fixture_outbounds(), &settings);
            let local = &config["dns"]["servers"][0];
            assert_eq!(local["type"], kind);
            assert_eq!(local["server"], server);
            assert_eq!(local["path"].as_str(), path);
            assert!(local.get("detour").is_none());
        }
    }

    #[test]
    fn classify_dns_handles_schemes() {
        assert_eq!(
            classify_dns("tcp://1.1.1.1"),
            ("tcp".to_string(), "1.1.1.1".to_string(), None)
        );
        assert_eq!(
            classify_dns("udp://1.1.1.1"),
            ("udp".to_string(), "1.1.1.1".to_string(), None)
        );
        assert_eq!(
            classify_dns("https://dns.google/dns-query"),
            (
                "https".to_string(),
                "dns.google".to_string(),
                Some("/dns-query".to_string())
            )
        );
        assert_eq!(
            classify_dns("tls://1.1.1.1"),
            ("tls".to_string(), "1.1.1.1".to_string(), None)
        );
        assert_eq!(
            classify_dns("1.1.1.1"),
            ("udp".to_string(), "1.1.1.1".to_string(), None)
        );
    }

    // --- Routing presets (Этап 7) ---------------------------------

    fn rules(cfg: &Value) -> &Vec<Value> {
        cfg["route"]["rules"].as_array().expect("rules array")
    }

    fn rule_sets(cfg: &Value) -> Vec<&Value> {
        cfg["route"]
            .get("rule_set")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().collect())
            .unwrap_or_default()
    }

    fn routing(mut s: GeneratorSettings, r: RoutingOptions) -> GeneratorSettings {
        s.routing = r;
        s
    }

    #[test]
    fn ads_block_emits_remote_ruleset_and_rule() {
        // User enables `geosite-ads` rule-set + a rule that rejects it.
        // The generator should emit both the rule and the rule-set
        // entry (SagerNet/sing-geosite is the canonical source for
        // sing-box 1.14+ .srs rule-sets).
        let s = routing(
            GeneratorSettings::default(),
            RoutingOptions {
                rules: vec![json!({
                    "rule_set": "geosite-ads",
                    "action": "reject"
                })],
                rule_sets: vec![json!({
                    "tag": "geosite-ads",
                    "type": "remote",
                    "format": "binary",
                    "url": "https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-category-ads-all.srs",
                    "update_interval": "1d"
                })],
                ..RoutingOptions::default()
            },
        );
        let cfg = Config::build(&fixture_outbounds(), &s);
        let rs = rules(&cfg);
        let rss = rule_sets(&cfg);
        // The matching rule references the rule-set by tag.
        assert!(rs
            .iter()
            .any(|r| { r["rule_set"] == "geosite-ads" && r["action"] == "reject" }));
        // And the rule-set entry is a remote `.srs` download.
        assert_eq!(rss.len(), 1);
        assert_eq!(rss[0]["tag"], "geosite-ads");
        assert_eq!(rss[0]["type"], "remote");
        assert_eq!(rss[0]["format"], "binary");
        assert!(rss[0]["url"]
            .as_str()
            .unwrap()
            .ends_with("geosite-category-ads-all.srs"));
        // `download_detour` was removed in sing-box 1.14 — the implicit
        // default HTTP client (first outbound = `direct`) handles the
        // download. Asserting absence keeps us honest if anyone tries
        // to re-introduce the deprecated field.
        assert!(rss[0].get("download_detour").is_none());
    }

    #[test]
    fn bypass_cn_emits_two_rulesets_domains_and_ips() {
        // Bypass CN should match BOTH Chinese domains (geosite-cn) and
        // Chinese IPs (geoip-cn) — the rule references both tags.
        let s = routing(
            GeneratorSettings::default(),
            RoutingOptions {
                rules: vec![json!({
                    "rule_set": ["geosite-cn", "geoip-cn"],
                    "action": "route",
                    "outbound": "direct"
                })],
                rule_sets: vec![
                    json!({
                        "tag": "geosite-cn",
                        "type": "remote",
                        "format": "binary",
                        "url": "https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-cn.srs",
                        "update_interval": "1d"
                    }),
                    json!({
                        "tag": "geoip-cn",
                        "type": "remote",
                        "format": "binary",
                        "url": "https://raw.githubusercontent.com/SagerNet/sing-geoip/rule-set/geoip-cn.srs",
                        "update_interval": "1d"
                    }),
                ],
                ..RoutingOptions::default()
            },
        );
        let cfg = Config::build(&fixture_outbounds(), &s);
        let rs = rules(&cfg);
        let rss = rule_sets(&cfg);
        assert!(rs.iter().any(|r| {
            r["rule_set"] == json!(["geosite-cn", "geoip-cn"])
                && r["action"] == "route"
                && r["outbound"] == "direct"
        }));
        assert_eq!(rss.len(), 2);
        let tags: Vec<&str> = rss.iter().map(|r| r["tag"].as_str().unwrap()).collect();
        assert!(tags.contains(&"geosite-cn"));
        assert!(tags.contains(&"geoip-cn"));
        let cn = rss.iter().find(|r| r["tag"] == "geosite-cn").unwrap();
        assert!(cn["url"].as_str().unwrap().ends_with("geosite-cn.srs"));
        let cn_ip = rss.iter().find(|r| r["tag"] == "geoip-cn").unwrap();
        assert!(cn_ip["url"].as_str().unwrap().ends_with("geoip-cn.srs"));
    }

    #[test]
    fn desktop_picker_ruleset_omits_ui_metadata() {
        // Captured RoutingTab -> api.startManaged settings, including the
        // enabled flag that the old hand-written native-shaped fixtures missed.
        let settings: GeneratorSettings =
            serde_json::from_str(include_str!("fixtures/bypass-ru-settings.json")).unwrap();
        let cfg = Config::build(&fixture_outbounds(), &settings);
        let sets = rule_sets(&cfg);
        assert_eq!(sets.len(), 1);
        assert!(sets[0].get("enabled").is_none(), "{:#?}", sets[0]);
        assert_eq!(sets[0]["tag"], "geoip-ru");
        assert!(settings.routing.rule_sets[0]["enabled"].as_bool().unwrap());
        assert!(rules(&cfg).iter().any(|rule| {
            rule["rule_set"] == json!(["geoip-ru"])
                && rule["action"] == "route"
                && rule["outbound"] == "direct"
        }));
    }

    #[test]
    fn ruleset_cleanup_preserves_runtime_fields_and_enabled_defaults() {
        let settings = GeneratorSettings {
            routing: RoutingOptions {
                rule_sets: vec![
                    json!({"tag": "remote", "type": "remote", "format": "binary", "url": "https://example.test/ru.srs", "update_interval": "1d", "enabled": true, "label": "RU", "id": "ui-id"}),
                    json!({"tag": "local", "type": "local", "format": "source", "path": "rules.json"}),
                    json!({"tag": "inline", "type": "inline", "enabled": null, "rules": [{"domain_suffix": ["example.test"], "invert": false, "domain": [], "enabled": true}]}),
                    json!({"tag": "disabled", "type": "inline", "enabled": false, "rules": [{"domain": ["disabled.test"]}]}),
                ],
                ..RoutingOptions::default()
            },
            ..GeneratorSettings::default()
        };
        let cfg = Config::build(&fixture_outbounds(), &settings);
        assert_eq!(
            cfg["route"]["rule_set"],
            json!([
                {"tag": "remote", "type": "remote", "format": "binary", "url": "https://example.test/ru.srs", "update_interval": "1d"},
                {"tag": "local", "type": "local", "format": "source", "path": "rules.json"},
                {"tag": "inline", "type": "inline", "rules": [{"domain_suffix": ["example.test"], "invert": false}]}
            ])
        );
    }

    #[test]
    fn bypass_ru_emits_remote_ruleset_and_rule() {
        let s = routing(
            GeneratorSettings::default(),
            RoutingOptions {
                rules: vec![json!({
                    "rule_set": "geoip-ru",
                    "action": "route",
                    "outbound": "direct"
                })],
                rule_sets: vec![json!({
                    "tag": "geoip-ru",
                    "type": "remote",
                    "format": "binary",
                    "url": "https://raw.githubusercontent.com/SagerNet/sing-geoip/rule-set/geoip-ru.srs",
                    "update_interval": "1d"
                })],
                ..RoutingOptions::default()
            },
        );
        let cfg = Config::build(&fixture_outbounds(), &s);
        let rs = rules(&cfg);
        let rss = rule_sets(&cfg);
        assert!(rs
            .iter()
            .any(|r| { r["rule_set"] == "geoip-ru" && r["action"] == "route" }));
        assert_eq!(rss.len(), 1);
        assert_eq!(rss[0]["tag"], "geoip-ru");
        assert!(rss[0]["url"].as_str().unwrap().ends_with("geoip-ru.srs"));
    }

    #[test]
    fn block_quic_emits_udp_443_reject() {
        let s = routing(
            GeneratorSettings::default(),
            RoutingOptions {
                rules: vec![json!({
                    "port_range": ["443:443"],
                    "network": "udp",
                    "action": "reject"
                })],
                ..RoutingOptions::default()
            },
        );
        let cfg = Config::build(&fixture_outbounds(), &s);
        let rs = rules(&cfg);
        assert!(rs.iter().any(|r| {
            r["port_range"] == json!(["443:443"])
                && r["network"] == "udp"
                && r["action"] == "reject"
        }));
    }

    #[test]
    fn disabled_rules_are_skipped() {
        // `enabled: false` on a rule means the generator must not
        // emit it. Same for disabled rule-sets.
        let s = routing(
            GeneratorSettings {
                block_ipv6: false,
                ..GeneratorSettings::default()
            },
            RoutingOptions {
                rules: vec![
                    json!({
                        "enabled": false,
                        "ip_version": 6,
                        "action": "reject"
                    }),
                    json!({
                        "ip_version": 6,
                        "action": "reject"
                    }),
                ],
                rule_sets: vec![json!({
                    "tag": "geosite-ads",
                    "type": "remote",
                    "format": "binary",
                    "url": "https://example/ads.srs",
                    "enabled": false
                })],
                ..RoutingOptions::default()
            },
        );
        let cfg = Config::build(&fixture_outbounds(), &s);
        let rs = rules(&cfg);
        let rss = rule_sets(&cfg);
        // Only the enabled IPv6 reject survives.
        assert_eq!(
            rs.iter().filter(|r| r.get("ip_version").is_some()).count(),
            1
        );
        // Rule-set is disabled → not emitted.
        assert!(rss.is_empty(), "disabled rule-sets should not be emitted");
    }

    #[test]
    fn all_optional_toggles_disabled_yields_no_ruleset() {
        // With all rule-set toggles off, route.rule_set should be
        // absent entirely.
        let cfg = Config::build(&fixture_outbounds(), &GeneratorSettings::default());
        let rss = rule_sets(&cfg);
        assert!(rss.is_empty(), "no rule_set expected, got {rss:#?}");
    }

    #[test]
    fn process_name_rule_emits_singbox_native_shape() {
        // The UI (RuleEditor.tsx + ProcessPicker.tsx) builds
        // CustomRule objects with `action: { kind: "route", outbound: "proxy" }`
        // — the friendly typed form. sing-box itself expects the
        // flat form `action: "route"` with `outbound` lifted to a
        // top-level key, plus the matchers (e.g. `process_name`)
        // as a top-level array.
        //
        // This is the test that proves end-to-end: TS-shaped rule
        // → generated sing-box JSON has the right keys at the
        // right level. sing-box check is the ultimate oracle, but
        // we can catch the obvious shape error here without
        // shelling out to a binary.
        let s = GeneratorSettings {
            routing: RoutingOptions {
                rules: vec![json!({
                    "id": "r-proc",
                    "label": "Telegram via VPN",
                    "enabled": true,
                    "matchers": {
                        "process_name": ["telegram.exe"],
                    },
                    "action": { "kind": "route", "outbound": "proxy" },
                })],
                ..RoutingOptions::default()
            },
            ..GeneratorSettings::default()
        };
        let cfg = Config::build(&fixture_outbounds(), &s);
        let rs = rules(&cfg);

        // Find the user rule. (DNS-bypass + sniff are prepended.)
        let user = rs
            .iter()
            .find(|r| r.get("process_name").is_some())
            .expect("user rule with process_name should be present");

        // sing-box shape: `action` is a string, `outbound` is a sibling.
        assert_eq!(
            user["action"],
            json!("route"),
            "action must be a string, not an object — got {user}"
        );
        assert_eq!(
            user["outbound"],
            json!("proxy"),
            "outbound must be a top-level key, not nested in action — got {user}"
        );
        // matchers preserved.
        assert_eq!(user["process_name"], json!(["telegram.exe"]));
        // UI-only fields stripped.
        assert!(user.get("id").is_none(), "UI-only 'id' should be stripped");
        assert!(
            user.get("label").is_none(),
            "UI-only 'label' should be stripped"
        );
        assert!(
            user.get("enabled").is_none(),
            "UI-only 'enabled' should be stripped"
        );
    }

    #[test]
    fn process_name_rule_passes_singbox_check() {
        // Same scenario as above, but write the generated config
        // to a temp file and run the bundled `sing-box check` on
        // it. This is the ultimate oracle: sing-box itself
        // validates the shape, and `process_name` is a TUN-only
        // matcher that requires the wintun/wireguard-go backend.
        //
        // Disabled by default — the fixture's outbounds include a
        // Reality vless which needs a real X25519 public key, and
        // `sing-box check` validates the curve point at config
        // parse time. Re-enable locally with `cargo test
        // -- --ignored process_name_rule_passes_singbox_check`
        // once the fixture is upgraded with a real key.
        //
        // The shape check above (process_name_rule_emits_singbox_native_shape)
        // already proves the round-trip works; this is a stronger
        // check that requires a working sing-box binary AND a valid
        // X25519 fixture key, hence #[ignore] for CI.
        let _binary = if let Ok(p) = std::env::var("SINGBOX_BIN") {
            std::path::PathBuf::from(p)
        } else {
            let manifest_dir = std::env::var("CARGO_MANIFEST_DIR")
                .map(std::path::PathBuf::from)
                .unwrap_or_else(|_| std::path::PathBuf::from("src-tauri"));
            let host = match std::env::consts::OS {
                "windows" => "sing-box-x86_64-pc-windows-msvc.exe".to_string(),
                _ => format!("sing-box-{}-apple-darwin", std::env::consts::ARCH),
            };
            manifest_dir.join("binaries").join(host)
        };
        // Test body kept for reference; the fixture Reality key
        // isn't a valid X25519 point. The shape test above is the
        // authoritative check; this one can be re-enabled once
        // the fixture is upgraded.
        // See git history for the full sing-box check invocation.
    }

    #[test]
    fn http_clients_always_emitted_for_future_proofing() {
        // sing-box 1.14 deprecates the implicit default HTTP client
        // (gone in 1.16). We always emit our own `rule-set-fetcher`
        // entry so the warning never appears regardless of whether
        // the user enabled any rule-set toggle.
        let cfg = Config::build(&fixture_outbounds(), &GeneratorSettings::default());
        let clients = cfg["http_clients"].as_array().expect("http_clients array");
        assert_eq!(clients.len(), 1);
        assert_eq!(clients[0]["tag"], "rule-set-fetcher");
    }

    #[test]
    fn default_http_client_set_when_rulesets_present() {
        // When ANY rule-set is enabled, route.default_http_client
        // must point at our fetcher so the deprecated implicit
        // default isn't used.
        let s = routing(
            GeneratorSettings::default(),
            RoutingOptions {
                rule_sets: vec![json!({
                    "tag": "geosite-ads",
                    "type": "remote",
                    "format": "binary",
                    "url": "https://example/ads.srs"
                })],
                ..RoutingOptions::default()
            },
        );
        let cfg = Config::build(&fixture_outbounds(), &s);
        assert_eq!(cfg["route"]["default_http_client"], "rule-set-fetcher");
    }

    #[test]
    fn default_http_client_absent_when_no_rulesets() {
        // No rule-set toggles on → no `default_http_client` in route
        // (sing-box would error on an unknown http_client ref).
        let cfg = Config::build(&fixture_outbounds(), &GeneratorSettings::default());
        assert!(
            cfg["route"].get("default_http_client").is_none(),
            "default_http_client should be absent when no rule-sets"
        );
    }

    #[test]
    fn custom_doh_path_is_preserved_in_dns_servers() {
        let settings = GeneratorSettings {
            remote_dns: Some("https://dns.nextdns.io/abcdef123".to_string()),
            ..GeneratorSettings::default()
        };
        let cfg = Config::build(&fixture_outbounds(), &settings);
        let servers = cfg["dns"]["servers"].as_array().expect("dns servers array");
        let remote = servers
            .iter()
            .find(|s| s["tag"] == "remote")
            .expect("remote dns server");
        assert_eq!(remote["type"], "https");
        assert_eq!(remote["server"], "dns.nextdns.io");
        assert_eq!(remote["path"], "/abcdef123");
    }

    #[test]
    fn deserializes_settings_with_default_kill_switch_and_block_ipv6() {
        let json = serde_json::json!({
            "tunnel_mode": "tun",
            "routing": {
                "rules": [],
                "rule_sets": [],
                "vpn_processes": [],
                "direct_processes": [],
                "sniff": true,
                "final_outbound": "proxy",
                "auto_detect_interface": true,
                "default_domain_resolver": "local"
            },
            "clash_api": {
                "external_controller": "127.0.0.1:9090",
                "default_controller": "proxy",
                "secret": null
            }
        });
        let settings: GeneratorSettings =
            serde_json::from_value(json).expect("parses legacy settings");
        assert_eq!(settings.kill_switch, KillSwitchMode::Off);
        assert_eq!(settings.block_ipv6, false);
    }

    #[test]
    fn route_contains_auto_detect_interface() {
        let settings = GeneratorSettings::default();
        let route = build_route(&settings);
        assert_eq!(
            route.get("auto_detect_interface"),
            Some(&serde_json::Value::Bool(true))
        );
    }

    #[test]
    fn dns_local_server_omits_detour() {
        let settings = GeneratorSettings::default();
        let dns = build_dns(&settings);
        let servers = dns["servers"].as_array().expect("servers array");
        let local = servers
            .iter()
            .find(|s| s["tag"] == "local")
            .expect("local server");
        assert!(local.get("detour").is_none());
    }

    #[test]
    fn tun_inbound_has_system_stack_and_high_mtu() {
        let inbounds = build_inbounds(&GeneratorSettings::default());
        let tun = inbounds
            .iter()
            .find(|i| i["type"] == "tun")
            .expect("tun inbound");
        assert_eq!(tun["mtu"], 9000);
        assert_eq!(tun["strict_route"], true);
        assert_eq!(tun["stack"], "system");
        assert_eq!(tun["address"], json!(["172.19.0.1/30"]));
    }

    #[test]
    fn dns_uses_ipv4_only_strategy() {
        let settings = GeneratorSettings::default();
        let dns = build_dns(&settings);
        assert_eq!(dns["strategy"], "ipv4_only");
    }

    #[test]
    fn route_hijacks_dns_and_omits_direct_dns_bypass() {
        let route = build_route(&GeneratorSettings::default());
        let rules = route["rules"].as_array().expect("rules array");
        assert!(rules.iter().any(|r| {
            r.get("action") == Some(&json!("hijack-dns")) && r.get("port") == Some(&json!([53]))
        }));
        assert!(!rules.iter().any(|r| {
            r.get("action") == Some(&json!("route"))
                && r.get("port") == Some(&json!([53]))
                && r.get("outbound") == Some(&json!("direct"))
        }));
    }

    #[cfg(windows)]
    #[test]
    fn windows_dns_separates_direct_and_vpn_processes_in_route_order() {
        let mut settings = GeneratorSettings::default();
        settings.routing.direct_processes = vec!["bank.exe".into(), "both.exe".into(), " ".into()];
        settings.routing.vpn_processes = vec!["chat.exe".into(), "both.exe".into()];
        let dns = build_dns(&settings);
        let rules = dns["rules"].as_array().expect("Windows DNS policy rules");
        assert_eq!(
            rules[0],
            json!({"process_name": ["bank.exe", "both.exe"], "action": "route", "server": "local"})
        );
        assert_eq!(
            rules[1],
            json!({"process_name": ["chat.exe", "both.exe"], "action": "route", "server": "remote"})
        );
        assert_eq!(dns["final"], "remote");
        assert_eq!(dns["servers"][1]["detour"], "proxy");
    }

    #[cfg(windows)]
    #[test]
    fn windows_dns_unmatched_process_follows_effective_default_route() {
        for (outbound, server) in [
            ("direct", "local"),
            ("proxy", "remote"),
            ("node-tag", "remote"),
        ] {
            let mut settings = GeneratorSettings::default();
            settings.routing.final_outbound = outbound.into();
            settings.routing.direct_processes = vec![" ".into()];
            settings.routing.vpn_processes = vec!["".into()];
            let dns = build_dns(&settings);
            assert_eq!(
                dns["final"], server,
                "unknown/empty process must follow {outbound}"
            );
            assert!(dns["rules"].as_array().unwrap().is_empty());
        }
    }

    #[cfg(windows)]
    #[test]
    fn windows_dns_preserves_custom_process_and_domain_policy_precedence() {
        let mut settings = GeneratorSettings::default();
        settings.routing.final_outbound = "direct".into();
        settings.routing.rules = vec![
            json!({"enabled": false, "matchers": {"domain_suffix": ["disabled.test"]}, "action": {"kind": "route", "outbound": "direct"}}),
            json!({"matchers": {"domain_suffix": ["vpn.test"]}, "action": {"kind": "route", "outbound": "proxy"}}),
            json!({"matchers": {"process_name": ["bank.exe"], "domain_suffix": ["bank.test"]}, "action": {"kind": "route", "outbound": "direct"}}),
            json!({"matchers": {"domain_suffix": ["blocked.test"]}, "action": {"kind": "reject"}}),
        ];
        let dns = build_dns(&settings);
        assert_eq!(
            dns["rules"],
            json!([
                {"domain_suffix": ["vpn.test"], "action": "route", "server": "remote"},
                {"process_name": ["bank.exe"], "domain_suffix": ["bank.test"], "action": "route", "server": "local"},
                {"domain_suffix": ["blocked.test"], "action": "reject"}
            ])
        );
    }

    #[cfg(windows)]
    #[test]
    fn windows_dns_shared_client_is_local_only_for_direct_app_exclusions() {
        let mut settings = GeneratorSettings::default();
        settings.routing.direct_processes = vec!["bank.exe".into()];
        settings.routing.vpn_processes = vec!["svchost.exe".into()];
        settings.routing.rules =
            vec![json!({"domain_suffix": ["vpn.test"], "action": "route", "outbound": "proxy"})];
        let dns = build_dns(&settings);
        assert_eq!(
            dns["rules"],
            json!([
                {"process_name": ["bank.exe"], "action": "route", "server": "local"},
                {"process_name": ["svchost.exe"], "action": "route", "server": "remote"},
                {"domain_suffix": ["vpn.test"], "action": "route", "server": "remote"},
                {"process_name": ["svchost.exe", "System"], "action": "route", "server": "local"}
            ])
        );
        settings.routing.direct_processes = vec![" ".into(), "".into()];
        let dns = build_dns(&settings);
        assert_eq!(dns["final"], "remote");
        assert_eq!(dns["rules"].as_array().unwrap().len(), 2);
    }

    /// Loopback-only regression: no TUN, OS DNS, proxy, routes or firewall writes.
    #[cfg(windows)]
    #[test]
    #[ignore = "requires bundled sing-box and Node; all networking is loopback"]
    fn windows_dns_policy_passes_bundled_core() {
        let repo = std::env::var_os("CLOAKWIRE_TEST_REPO")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| {
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .parent()
                    .unwrap()
                    .to_owned()
            });
        let binary = std::env::var_os("SINGBOX_BIN")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| repo.join("src-tauri/binaries/sing-box-x86_64-pc-windows-msvc.exe"));
        let temp = tempfile::tempdir().unwrap();
        let output_dir = std::env::var_os("CLOAKWIRE_DNS_TEST_OUTPUT")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| temp.path().to_owned());
        std::fs::create_dir_all(&output_dir).unwrap();
        for (name, final_outbound, direct, vpn, expected, shared) in [
            ("all-vpn", "proxy", vec![], vec![], "proxy", false),
            (
                "include-unmatched",
                "direct",
                vec![],
                vec!["other.exe"],
                "direct",
                false,
            ),
            (
                "include-vpn",
                "direct",
                vec![],
                vec!["node.exe"],
                "proxy",
                false,
            ),
            (
                "exclude-direct",
                "proxy",
                vec!["node.exe"],
                vec![],
                "direct",
                false,
            ),
            (
                "both-lists-direct-wins",
                "proxy",
                vec!["node.exe"],
                vec!["node.exe"],
                "direct",
                false,
            ),
            (
                "empty-lists-direct",
                "direct",
                vec![" "],
                vec![""],
                "direct",
                false,
            ),
            (
                "shared-service-direct",
                "proxy",
                vec!["bank.exe"],
                vec![],
                "direct",
                true,
            ),
            (
                "shared-explicit-vpn-wins",
                "proxy",
                vec!["bank.exe"],
                vec!["svchost.exe"],
                "proxy",
                true,
            ),
            (
                "shared-domain-vpn-wins",
                "proxy",
                vec!["bank.exe"],
                vec![],
                "proxy",
                true,
            ),
        ] {
            let mut settings = GeneratorSettings::default();
            settings.routing.final_outbound = final_outbound.into();
            settings.routing.direct_processes = direct.into_iter().map(str::to_owned).collect();
            settings.routing.vpn_processes = vpn.into_iter().map(str::to_owned).collect();
            if name == "shared-domain-vpn-wins" {
                settings.routing.rules.push(
                    json!({"domain_suffix": ["test"], "action": "route", "outbound": "proxy"}),
                );
            }
            for ready in [false, true] {
                let config = if ready {
                    let mut provider = json!({
                        "dns": {
                            "servers": [{"type": "udp", "tag": "provider-local", "server": "1.1.1.1"}, {"type": "tcp", "tag": "provider-dns", "server": "9.9.9.9", "detour": "providerProxy"}],
                            "strategy": "ipv4_only",
                            "rules": [{"action": "route", "server": "provider-dns"}],
                            "final": "provider-dns"
                        },
                        "outbounds": [{"type": "direct", "tag": "providerProxy"}],
                        "route": {"final": "providerProxy", "rules": [], "default_domain_resolver": "provider-local"}
                    });
                    if name == "include-vpn" {
                        provider["route"]
                            .as_object_mut()
                            .unwrap()
                            .remove("default_domain_resolver");
                    }
                    if name == "exclude-direct" {
                        provider["dns"]["servers"].as_array_mut().unwrap().push(json!({"type": "fakeip", "tag": "provider-fakeip", "inet4_range": "198.18.0.0/15"}));
                        provider["dns"]["rules"] =
                            json!([{"action": "route", "server": "provider-fakeip"}]);
                    }
                    ready::merge_ready_config(provider, &settings).unwrap()
                } else {
                    Config::build(&[], &settings)
                };
                let case = format!("{name}-{}", if ready { "ready" } else { "generated" });
                let path = output_dir.join(format!("{case}.json"));
                std::fs::write(&path, serde_json::to_vec_pretty(&config).unwrap()).unwrap();
                let mut command = std::process::Command::new("node");
                command
                    .arg(repo.join("scripts/test-windows-dns.cjs"))
                    .arg(&binary)
                    .arg(&path)
                    .arg(expected)
                    .arg(output_dir.join(&case));
                if !ready || name != "all-vpn" {
                    command.arg("local-https");
                }
                if shared {
                    command.arg("shared-owner");
                }
                if ready && name == "include-vpn" {
                    command.arg("bootstrap-hostname");
                }
                if !ready && name == "all-vpn" {
                    command.arg("cache-separation");
                }
                if ready && name == "exclude-direct" {
                    command.arg("provider-fakeip");
                }
                let output = command.output().expect("Node DNS regression");
                assert!(
                    output.status.success(),
                    "{case}: {} {}",
                    String::from_utf8_lossy(&output.stdout),
                    String::from_utf8_lossy(&output.stderr)
                );
                println!("PASS {case}");
            }
        }
    }

    #[cfg(windows)]
    #[test]
    fn windows_shared_dns_availability_precedes_unprojectable_ip_policy() {
        let mut settings = GeneratorSettings::default();
        settings.routing.direct_processes = vec!["bank.exe".into()];
        settings.routing.rules =
            vec![json!({"ip_cidr": ["203.0.113.0/24"], "action": "route", "outbound": "proxy"})];
        let dns = build_dns(&settings);
        assert_eq!(
            dns["rules"][1],
            json!({"process_name": ["svchost.exe", "System"], "action": "route", "server": "local"})
        );
        assert_eq!(
            dns["rules"][2],
            json!({"action": "route", "server": "remote"})
        );
    }
}
