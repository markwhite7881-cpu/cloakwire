//! Keep Android subscription DNS on Bionic's system resolver.
//! Do not emit provider hostnames, addresses or request URLs to the device log.
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use std::net::ToSocketAddrs;

pub(super) struct SystemResolver;

impl Resolve for SystemResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().to_owned();
        Box::pin(async move {
            let addresses =
                tokio::task::spawn_blocking(move || (host, 0u16).to_socket_addrs()).await??;
            Ok(Box::new(addresses) as Addrs)
        })
    }
}
