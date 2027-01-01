//! Determine a TCP probe target without guessing between multiple proxy servers.
use serde_json::Value;

pub(crate) fn endpoint(config: &Value) -> Option<(String, u16)> {
    let Some(outbounds) = config.get("outbounds").and_then(Value::as_array) else {
        return dialer(config);
    };
    let mut tag = config.pointer("/route/final").and_then(Value::as_str);
    // Bound selector traversal even for cyclic provider configurations.
    for _ in 0..outbounds.len().min(12) {
        let Some(target) = tag else { break };
        let selected = outbounds
            .iter()
            .find(|o| o["tag"].as_str() == Some(target))?;
        match selected["type"].as_str()? {
            "selector" => tag = selected["default"].as_str(),
            "direct" | "block" | "dns" => break,
            _ => return dialer(selected),
        }
    }
    let mut candidates = outbounds.iter().filter(|o| o.get("server").is_some());
    let first = candidates.next()?;
    if candidates.next().is_some() {
        return None;
    }
    dialer(first)
}

fn dialer(out: &Value) -> Option<(String, u16)> {
    if !matches!(
        out["type"].as_str()?,
        "vmess" | "vless" | "trojan" | "shadowsocks" | "http" | "socks" | "anytls" | "shadowtls"
    ) || out["detour"].as_str().is_some()
        || out["network"] == "udp"
        || out.pointer("/transport/type").and_then(Value::as_str) == Some("quic")
    {
        return None;
    }
    let port = u16::try_from(out["server_port"].as_u64()?).ok()?;
    let host = out["server"].as_str()?.trim();
    if host.is_empty() || host.contains(['/', '@', '?', '#']) || port == 0 {
        return None;
    }
    Some((host.to_owned(), port))
}

#[cfg(test)]
mod tests {
    use super::endpoint;
    use serde_json::json;

    #[test]
    fn finds_single_or_selected_tcp_dialer() {
        let mut config = json!({"outbounds":[{"type":"direct","tag":"local"},
          {"type":"vless","server":"first.example","server_port":443,"tag":"one"}]});
        assert_eq!(endpoint(&config), Some(("first.example".into(), 443)));
        config["outbounds"].as_array_mut().unwrap().push(json!({
          "type":"trojan","server":"second.example","server_port":8443,"tag":"two"}));
        assert_eq!(endpoint(&config), None);
        config["route"] = json!({"final":"choice"});
        config["outbounds"]
            .as_array_mut()
            .unwrap()
            .push(json!({"type":"selector","tag":"choice","default":"two"}));
        assert_eq!(endpoint(&config), Some(("second.example".into(), 8443)));
        config["outbounds"][3]["default"] = json!("choice");
        assert_eq!(endpoint(&config), None);
    }

    #[test]
    fn omits_unrepresentative_or_invalid_targets() {
        for bad in [
            json!({"type":"tuic","server":"udp.example","server_port":443}),
            json!({"type":"vless","server":"host","server_port":0}),
            json!({"type":"http","server":"host","server_port":65537}),
            json!({"type":"vless","server":"https://user@host","server_port":443}),
            json!({"type":"vmess","detour":"upstream","server":"host","server_port":443}),
        ] {
            assert_eq!(endpoint(&bad), None);
        }
    }
}
