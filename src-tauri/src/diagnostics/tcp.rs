//! TCP latency is a reachability hint, separate from tunnel health checks.
use std::{
    future::Future,
    io,
    net::{Ipv6Addr, SocketAddr},
    time::{Duration, Instant},
};
use tokio::net::TcpStream;

async fn resolve(host: &str, port: u16) -> io::Result<impl Iterator<Item = SocketAddr> + '_> {
    // Older saved profiles kept URI brackets, which lookup_host rejects.
    let host = host
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .filter(|s| s.parse::<Ipv6Addr>().is_ok())
        .unwrap_or(host);
    tokio::net::lookup_host((host, port)).await
}

pub(crate) async fn latency(host: &str, port: u16, budget: Duration) -> Option<u32> {
    let started = Instant::now();
    tokio::time::timeout(budget, async {
        let addresses = resolve(host, port).await.ok()?;
        let (preferred, alternate) = dial_order(addresses)?;
        let remaining = budget.checked_sub(started.elapsed())?;
        let primary = TcpStream::connect(preferred.as_slice());
        if alternate.is_empty() {
            primary.await.ok()?;
        } else {
            let fallback = TcpStream::connect(alternate.as_slice());
            first_success(
                primary,
                fallback,
                (remaining / 4).min(Duration::from_millis(250)),
            )
            .await
            .ok()?;
        }
        Some(started.elapsed().as_millis().min(u32::MAX as u128) as u32)
    })
    .await
    .ok()
    .flatten()
}

// Keep the system resolver's preference and race at most two sockets at a time.
// If DNS only returned one family, let a second address cover a stalled first one.
fn dial_order(
    mut addresses: impl Iterator<Item = SocketAddr>,
) -> Option<(Vec<SocketAddr>, Vec<SocketAddr>)> {
    let first = addresses.next()?;
    let mut preferred = vec![first];
    let mut alternate = Vec::new();
    for addr in addresses {
        if addr == first {
            continue;
        }
        if addr.is_ipv4() == first.is_ipv4() {
            preferred.push(addr);
        } else {
            alternate.push(addr);
        }
    }
    if alternate.is_empty() && preferred.len() > 1 {
        alternate = preferred.split_off(1);
    }
    Some((preferred, alternate))
}

async fn first_success<T>(
    preferred: impl Future<Output = io::Result<T>>,
    fallback: impl Future<Output = io::Result<T>>,
    delay: Duration,
) -> io::Result<T> {
    tokio::pin!(preferred, fallback);
    tokio::select! {
        result = &mut preferred => return match result {
            Ok(stream) => Ok(stream),
            Err(_) => fallback.await,
        },
        _ = tokio::time::sleep(delay) => {}
    }
    // Either attempt can fail first. Only a success should cancel the other.
    tokio::select! {
        result = &mut preferred => match result {
            Ok(stream) => Ok(stream),
            Err(_) => fallback.await,
        },
        result = &mut fallback => match result {
            Ok(stream) => Ok(stream),
            Err(_) => preferred.await,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prefers_resolver_order_and_staggers_the_other_family() {
        let a: SocketAddr = "[::1]:80".parse().unwrap();
        let b: SocketAddr = "[::1]:81".parse().unwrap();
        let c: SocketAddr = "127.0.0.1:80".parse().unwrap();
        assert_eq!(
            dial_order([a, b, c].into_iter()),
            Some((vec![a, b], vec![c]))
        );
        assert_eq!(dial_order([a, b].into_iter()), Some((vec![a], vec![b])));
        assert_eq!(dial_order([c, c].into_iter()), Some((vec![c], vec![])));
    }

    #[tokio::test]
    async fn failed_alternate_does_not_cancel_the_primary() {
        let primary = async {
            tokio::time::sleep(Duration::from_millis(30)).await;
            Ok(1)
        };
        let failure = async { Err(io::Error::from(io::ErrorKind::ConnectionRefused)) };
        assert_eq!(
            first_success(primary, failure, Duration::ZERO)
                .await
                .unwrap(),
            1
        );
    }

    #[tokio::test]
    async fn stalled_first_family_cannot_hide_working_alternate_family() {
        let attempt = first_success(
            std::future::pending(),
            async { Ok("fallback") },
            Duration::from_millis(15),
        );
        assert_eq!(
            tokio::time::timeout(Duration::from_millis(400), attempt)
                .await
                .unwrap()
                .unwrap(),
            "fallback"
        );
    }

    #[tokio::test]
    async fn early_success_does_not_start_another_connection() {
        let attempt = first_success(
            async { Ok("primary") },
            async { panic!("fallback started") },
            Duration::from_secs(1),
        );
        assert_eq!(attempt.await.unwrap(), "primary");
    }

    #[tokio::test]
    async fn saved_ipv6_literals_resolve_with_and_without_uri_brackets() {
        let expected: SocketAddr = "[::1]:443".parse().unwrap();
        for host in ["[::1]", "::1"] {
            let addresses = resolve(host, 443).await.unwrap().collect::<Vec<_>>();
            assert_eq!(addresses, vec![expected]);
        }
    }

    #[tokio::test]
    async fn local_service_is_reachable_by_address_and_name() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        for host in ["127.0.0.1", "localhost"] {
            assert!(
                latency(host, port, Duration::from_secs(2)).await.is_some(),
                "{host}"
            );
        }
    }

    #[tokio::test]
    async fn ipv6_latency_matches_the_hosts_loopback_policy() {
        let listener = tokio::net::TcpListener::bind("[::1]:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        // A system-wide IPv6 block can also deny a direct connection to ::1.
        // Check this independently of the probe, then require the same outcome.
        let permitted = match TcpStream::connect(addr).await {
            Ok(_) => true,
            Err(error) if error.kind() == io::ErrorKind::PermissionDenied => false,
            Err(error) => panic!("direct IPv6 loopback: {error}"),
        };
        for host in ["[::1]", "::1"] {
            let result = latency(host, addr.port(), Duration::from_secs(2)).await;
            assert_eq!(result.is_some(), permitted, "{host}");
        }
    }
}
