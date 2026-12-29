//! Windows IP Helper snapshots for selected-profile diagnostics.
//! These calls read the active IPv4 configuration. They never modify routes.
use super::{select_routes, HealthIssue, PhysicalNetwork, Route};
use std::{net::Ipv4Addr, ptr, slice};
use windows_sys::Win32::{
    NetworkManagement::{
        IpHelper::{
            FreeMibTable, GetIfEntry2, GetIpForwardTable2, GetIpInterfaceEntry,
            GetUnicastIpAddressTable, InitializeIpInterfaceEntry, IF_TYPE_SOFTWARE_LOOPBACK,
            IF_TYPE_TUNNEL, MIB_IF_ROW2, MIB_IPFORWARD_ROW2, MIB_IPFORWARD_TABLE2,
            MIB_IPINTERFACE_ROW, MIB_UNICASTIPADDRESS_ROW, MIB_UNICASTIPADDRESS_TABLE,
        },
        Ndis::IfOperStatusUp,
    },
    Networking::WinSock::{IpDadStatePreferred, AF_INET, SOCKADDR_INET},
};

// Each pointer comes from a successful IP Helper table query. Keep its
// allocation alive while reading rows, including on early returns.
struct Table<T>(*mut T);
impl<T> Drop for Table<T> {
    fn drop(&mut self) {
        // SAFETY: this is the unique owner of the OS-allocated table.
        unsafe { FreeMibTable(self.0.cast()) }
    }
}

pub(super) fn snapshot() -> Result<PhysicalNetwork, HealthIssue> {
    let mut routes: *mut MIB_IPFORWARD_TABLE2 = ptr::null_mut();
    let mut addresses: *mut MIB_UNICASTIPADDRESS_TABLE = ptr::null_mut();
    // SAFETY: both functions fill an out pointer. The C bindings provide
    // the aligned offset of the first row (there may be padding after the
    // count). Each allocation contains NumEntries rows of the declared type.
    unsafe {
        if GetIpForwardTable2(AF_INET, &mut routes) != 0 || routes.is_null() {
            return Err(HealthIssue::NetworkUnavailable);
        }
        let routes = Table(routes);
        if GetUnicastIpAddressTable(AF_INET, &mut addresses) != 0 || addresses.is_null() {
            return Err(HealthIssue::NetworkUnavailable);
        }
        let addresses = Table(addresses);
        let route_rows = slice::from_raw_parts(
            ptr::addr_of!((*routes.0).Table).cast::<MIB_IPFORWARD_ROW2>(),
            (*routes.0).NumEntries as usize,
        );
        let address_rows = slice::from_raw_parts(
            ptr::addr_of!((*addresses.0).Table).cast::<MIB_UNICASTIPADDRESS_ROW>(),
            (*addresses.0).NumEntries as usize,
        );
        candidates(route_rows, address_rows)
    }
}

fn ipv4(addr: &SOCKADDR_INET) -> Option<Ipv4Addr> {
    // SAFETY: si_family is common to the sockaddr variants. S_addr stores
    // the four network-order octets in memory, regardless of native endianness.
    unsafe {
        if addr.si_family != AF_INET {
            return None;
        }
        Some(Ipv4Addr::from(addr.Ipv4.sin_addr.S_un.S_addr.to_ne_bytes()))
    }
}

fn is_physical_up(adapter: &MIB_IF_ROW2) -> bool {
    // MIB_IF_ROW2.InterfaceAndOperStatusFlags.HardwareInterface is bit 0.
    adapter.InterfaceAndOperStatusFlags._bitfield & 1 != 0
        && adapter.OperStatus == IfOperStatusUp
        && !matches!(adapter.Type, IF_TYPE_SOFTWARE_LOOPBACK | IF_TYPE_TUNNEL)
}

fn candidates(
    routes: &[MIB_IPFORWARD_ROW2],
    addresses: &[MIB_UNICASTIPADDRESS_ROW],
) -> Result<PhysicalNetwork, HealthIssue> {
    let mut rows = Vec::new();
    for route in routes {
        if route.DestinationPrefix.PrefixLength != 0
            || ipv4(&route.DestinationPrefix.Prefix) != Some(Ipv4Addr::UNSPECIFIED)
            || route.Loopback != 0
        {
            continue;
        }
        let Some(gateway) = ipv4(&route.NextHop) else {
            continue;
        };
        // A removed adapter or incomplete query invalidates the snapshot.
        // Never guess a different interface after a read failure.
        // SAFETY: the rows are C data with valid zero representations. Use
        // the same interface LUID for both queries to avoid index reuse.
        let (adapter, link) = unsafe {
            let mut adapter: MIB_IF_ROW2 = std::mem::zeroed();
            adapter.InterfaceLuid = route.InterfaceLuid;
            if GetIfEntry2(&mut adapter) != 0 || adapter.InterfaceIndex != route.InterfaceIndex {
                return Err(HealthIssue::NetworkUnavailable);
            }
            if !is_physical_up(&adapter) {
                continue;
            }
            let mut link: MIB_IPINTERFACE_ROW = std::mem::zeroed();
            InitializeIpInterfaceEntry(&mut link);
            link.Family = AF_INET;
            link.InterfaceLuid = route.InterfaceLuid;
            if GetIpInterfaceEntry(&mut link) != 0 || link.InterfaceIndex != route.InterfaceIndex {
                return Err(HealthIssue::NetworkUnavailable);
            }
            (adapter, link)
        };
        let end = adapter
            .Alias
            .iter()
            .position(|unit| *unit == 0)
            .ok_or(HealthIssue::NetworkUnavailable)?;
        let interface = String::from_utf16(&adapter.Alias[..end])
            .map_err(|_| HealthIssue::NetworkUnavailable)?;
        let local = addresses
            .iter()
            .filter(|addr| {
                addr.InterfaceIndex == route.InterfaceIndex
                && addr.DadState == IpDadStatePreferred
                // SAFETY: Value is the 64-bit integer view of NET_LUID.
                && unsafe { addr.InterfaceLuid.Value == route.InterfaceLuid.Value }
            })
            .filter_map(|addr| ipv4(&addr.Address))
            .map(|ip| ip.to_string())
            .collect();
        rows.push(Route {
            interface,
            index: route.InterfaceIndex,
            gateway: gateway.to_string(),
            addresses: local,
            metric: u64::from(route.Metric) + u64::from(link.Metric),
            physical: true,
            up: true,
        });
    }
    select_routes(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_up_hardware_adapters_qualify() {
        // SAFETY: zero-initialized scalar fields are valid for these C rows.
        let mut adapter: MIB_IF_ROW2 = unsafe { std::mem::zeroed() };
        adapter.Type = 6; // Ethernet
        adapter.OperStatus = IfOperStatusUp;
        assert!(!is_physical_up(&adapter));
        adapter.InterfaceAndOperStatusFlags._bitfield = 1;
        assert!(is_physical_up(&adapter));
        adapter.Type = IF_TYPE_TUNNEL;
        assert!(!is_physical_up(&adapter));
        adapter.Type = 6;
        adapter.OperStatus = 2; // Down
        assert!(!is_physical_up(&adapter));
    }

    #[test]
    fn gateway_octets_stay_in_network_order() {
        // SAFETY: zero is a valid unspecified sockaddr.
        let mut addr: SOCKADDR_INET = unsafe { std::mem::zeroed() };
        assert_eq!(ipv4(&addr), None);
        addr.Ipv4.sin_family = AF_INET;
        addr.Ipv4.sin_addr.S_un.S_addr = u32::from_ne_bytes([192, 0, 2, 1]);
        assert_eq!(ipv4(&addr), Some(Ipv4Addr::new(192, 0, 2, 1)));
    }
}
