//! Pick a free alias in the managed runtime copy. A matching name is never
//! proof of device ownership, especially for provider-supplied profiles.
use crate::config::DEFAULT_TUN_INTERFACE_NAME;
use crate::error::{AppError, AppResult};
use serde_json::Value;
use std::{collections::HashSet, path::Path};
use windows_sys::Win32::NetworkManagement::IpHelper::ConvertInterfaceAliasToLuid;
use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};

fn alias_exists(name: &str) -> bool {
    let wide: Vec<u16> = name.encode_utf16().chain(Some(0)).collect();
    let mut luid = std::mem::MaybeUninit::uninit();
    // Both buffers live through this synchronous, read-only IP Helper call.
    unsafe { ConvertInterfaceAliasToLuid(wide.as_ptr(), luid.as_mut_ptr()) == 0 }
}

// A disconnected adapter may still have a registered connection name after
// it has disappeared from the IP interface table.
fn registered_names() -> HashSet<String> {
    let network = RegKey::predef(HKEY_LOCAL_MACHINE);
    let Ok(class) = network.open_subkey(
        r"SYSTEM\CurrentControlSet\Control\Network\{4D36E972-E325-11CE-BFC1-08002BE10318}",
    ) else {
        return HashSet::new();
    };
    class
        .enum_keys()
        .flatten()
        .filter_map(|id| {
            let connection = class.open_subkey(format!(r"{id}\Connection")).ok()?;
            let name: String = connection.get_value("Name").ok()?;
            Some(name.to_lowercase())
        })
        .collect()
}

fn select_free_aliases(config: &mut Value, taken: impl Fn(&str) -> bool) -> AppResult<bool> {
    let Some(inbounds) = config.get_mut("inbounds").and_then(Value::as_array_mut) else {
        return Ok(false);
    };
    let mut reserved: HashSet<_> = inbounds
        .iter()
        .filter_map(|inbound| inbound["interface_name"].as_str())
        .map(str::to_lowercase)
        .collect();
    let mut assigned = HashSet::new();
    let mut changed = false;
    for inbound in inbounds
        .iter_mut()
        .filter(|inbound| inbound["type"] == "tun")
    {
        let requested = inbound["interface_name"]
            .as_str()
            .filter(|name| !name.is_empty());
        let preferred = requested.unwrap_or(DEFAULT_TUN_INTERFACE_NAME);
        if !taken(preferred) && assigned.insert(preferred.to_lowercase()) {
            if requested.is_none() {
                inbound["interface_name"] = Value::from(DEFAULT_TUN_INTERFACE_NAME);
                changed = true;
            }
            continue;
        }
        let available = (1..=64)
            .map(|index| format!("CloakWire-{index}"))
            .find(|name| !reserved.contains(&name.to_lowercase()) && !taken(name))
            .ok_or_else(|| AppError::Spawn("no free TUN interface name".into()))?;
        reserved.insert(available.to_lowercase());
        inbound["interface_name"] = Value::String(available);
        changed = true;
    }
    Ok(changed)
}

pub(crate) fn avoid_tun_collision(path: &Path) -> AppResult<()> {
    let mut config: Value = serde_json::from_slice(&std::fs::read(path)?)?;
    let names = std::cell::LazyCell::new(registered_names);
    if select_free_aliases(&mut config, |name| {
        alias_exists(name) || names.contains(&name.to_lowercase())
    })? {
        std::fs::write(path, serde_json::to_vec_pretty(&config)?)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_a_conflicting_tun_is_renamed() {
        let mut config = json!({"inbounds":[
            {"type":"mixed","tag":"mixed-in"},
            {"type":"tun","tag":"t","interface_name":"singbox-tun"},
            {"type":"tun","interface_name":"Office"},
            {"type":"tun","interface_name":"CloakWire-2"}
        ],"route":{"rules":[{"inbound":["t"]}]}});
        let mut expected = config.clone();
        expected["inbounds"][1]["interface_name"] = json!("CloakWire-3");
        assert!(select_free_aliases(&mut config, |name| matches!(
            name,
            "singbox-tun" | "CloakWire-1"
        ))
        .unwrap());
        assert_eq!(config, expected);
    }

    #[test]
    fn no_rewrite_for_proxy_or_free_alias() {
        let mut config =
            json!({"inbounds":[{"type":"mixed"},{"type":"tun","interface_name":"Office"}]});
        assert!(!select_free_aliases(&mut config, |_| false).unwrap());
        let mut proxy = json!({"inbounds":[{"type":"mixed"}]});
        assert!(!select_free_aliases(&mut proxy, |_| panic!("unexpected lookup")).unwrap());
    }

    #[test]
    fn missing_alias_and_exhaustion_are_bounded() {
        let mut config = json!({"inbounds":[{"type":"tun"}]});
        assert!(select_free_aliases(&mut config, |_| true).is_err());
        assert!(select_free_aliases(&mut config, |_| false).unwrap());
        assert_eq!(
            config["inbounds"][0]["interface_name"],
            DEFAULT_TUN_INTERFACE_NAME
        );
    }
}
