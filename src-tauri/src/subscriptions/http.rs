use std::net::IpAddr;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::header::{ACCEPT, CONTENT_TYPE, LOCATION, USER_AGENT};
use reqwest::{redirect, Client, StatusCode};
use url::{Host, Url};
use uuid::Uuid;

use crate::error::{AppError, AppResult};

use super::metadata::parse_metadata;
use super::model::ProviderMetadata;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_BODY_BYTES: usize = 10 * 1024 * 1024;
const MAX_REDIRECTS: usize = 10;

#[derive(Clone)]
pub struct FetchedPayload {
    pub bytes: Vec<u8>,
    pub content_type: Option<String>,
    pub metadata: ProviderMetadata,
    pub status: u16,
}

#[derive(Debug, Clone)]
pub struct SubscriptionHttpClient {
    client: Client,
    timeout: Duration,
}

impl SubscriptionHttpClient {
    pub fn new() -> AppResult<Self> {
        Self::build(REQUEST_TIMEOUT)
    }

    #[cfg(test)]
    pub(crate) fn with_timeout(timeout: Duration) -> AppResult<Self> {
        Self::build(timeout)
    }

    fn build(timeout: Duration) -> AppResult<Self> {
        let builder = Client::builder()
            .timeout(timeout)
            .referer(false)
            .redirect(redirect::Policy::none());
        #[cfg(target_os = "android")]
        let builder = builder.dns_resolver(std::sync::Arc::new(super::resolver::SystemResolver));
        let client = builder
            .build()
            .map_err(|_| AppError::Subscription("subscription HTTP client setup failed".into()))?;
        Ok(Self { client, timeout })
    }

    pub async fn fetch(
        &self,
        url: &Url,
        hwid: Uuid,
        app_version: &str,
        platform: &str,
    ) -> AppResult<FetchedPayload> {
        let _ = app_version;
        validate_initial_url(url)?;
        // One budget for all hops and the streamed payload, even on a redirect loop.
        tokio::time::timeout(self.timeout, self.fetch_inner(url, hwid, platform))
            .await
            .map_err(|_| AppError::Subscription("subscription request timed out".into()))?
    }

    async fn fetch_inner(
        &self,
        url: &Url,
        hwid: Uuid,
        platform: &str,
    ) -> AppResult<FetchedPayload> {
        let mut current = url.clone();
        let mut redirects = 0;
        let mut identify = true;
        let response = loop {
            // Keep the existing panel-compatible UA. Device identifiers are private
            // to the original provider, including when it delegates to a CDN.
            let mut request = self
                .client
                .get(current.clone())
                .header(USER_AGENT, "v2rayN/6.40")
                .header(ACCEPT, "application/json, text/plain");
            if identify {
                request = request
                    .header("X-HWID", hwid.to_string())
                    .header("X-Device-OS", platform)
                    .header(
                        "X-Device-Model",
                        if platform == "Android" {
                            "Cloakwire"
                        } else {
                            "Cloakwire Desktop"
                        },
                    );
            }
            let response = request.send().await.map_err(map_request_error)?;
            if !matches!(response.status().as_u16(), 301 | 302 | 303 | 307 | 308) {
                break response;
            }
            let blocked = || AppError::UnsafeRedirect("subscription redirect was blocked".into());
            let next = response
                .headers()
                .get(LOCATION)
                .and_then(|location| location.to_str().ok())
                .and_then(|location| current.join(location).ok())
                .ok_or_else(blocked)?;
            if redirects >= MAX_REDIRECTS || !redirect_is_allowed(Some(&current), &next) {
                return Err(blocked());
            }
            identify &= current.origin() == next.origin();
            current = next;
            redirects += 1;
        };

        let status = response.status();
        validate_status(status)?;
        if response
            .content_length()
            .is_some_and(|length| length > MAX_BODY_BYTES as u64)
        {
            return Err(AppError::PayloadTooLarge);
        }

        let content_type = response
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.split(';').next())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_owned);
        let metadata = parse_metadata(response.headers())?;
        let mut stream = response.bytes_stream();
        let mut bytes = Vec::new();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|_| {
                AppError::Subscription("subscription response body read failed".into())
            })?;
            if bytes.len().saturating_add(chunk.len()) > MAX_BODY_BYTES {
                return Err(AppError::PayloadTooLarge);
            }
            bytes.extend_from_slice(&chunk);
        }

        Ok(FetchedPayload {
            bytes,
            content_type,
            metadata,
            status: status.as_u16(),
        })
    }
}

fn validate_initial_url(url: &Url) -> AppResult<()> {
    match url.scheme() {
        "https" => Ok(()),
        "http" if is_local_url(url) => Ok(()),
        "http" => Err(AppError::UnsafeRedirect(
            "non-local subscription HTTP is blocked".into(),
        )),
        _ => Err(AppError::UnsafeRedirect(
            "subscription URL scheme is blocked".into(),
        )),
    }
}

fn redirect_is_allowed(previous: Option<&Url>, next: &Url) -> bool {
    if !next.username().is_empty()
        || next.password().is_some()
        || previous.is_some_and(|url| !is_local_url(url) && is_local_url(next))
        || !matches!(next.scheme(), "http" | "https")
    {
        return false;
    }
    if next.scheme() == "http" && !is_local_url(next) {
        return false;
    }
    if previous.is_some_and(|url| url.scheme() == "https") && next.scheme() == "http" {
        return previous.is_some_and(is_local_url) && is_local_url(next);
    }
    true
}

fn is_local_url(url: &Url) -> bool {
    match url.host() {
        Some(Host::Domain(domain)) => domain.eq_ignore_ascii_case("localhost"),
        Some(Host::Ipv4(address)) => IpAddr::V4(address).is_loopback(),
        Some(Host::Ipv6(address)) => IpAddr::V6(address).is_loopback(),
        None => false,
    }
}

fn map_request_error(error: reqwest::Error) -> AppError {
    if error.is_redirect() {
        AppError::UnsafeRedirect("subscription redirect was blocked".into())
    } else if error.is_timeout() {
        AppError::Subscription("subscription request timed out".into())
    } else {
        AppError::Subscription("subscription request failed".into())
    }
}

fn validate_status(status: StatusCode) -> AppResult<()> {
    match status {
        status if status.is_success() => Ok(()),
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => Err(AppError::SubscriptionAuth(
            format!("provider returned HTTP status {}", status.as_u16()),
        )),
        StatusCode::GONE => Err(AppError::SubscriptionExpired(format!(
            "provider returned HTTP status {}",
            status.as_u16()
        ))),
        StatusCode::PAYLOAD_TOO_LARGE => Err(AppError::PayloadTooLarge),
        status => Err(AppError::Subscription(format!(
            "provider returned HTTP status {}",
            status.as_u16()
        ))),
    }
}

#[cfg(test)]
mod tests {
    use super::redirect_is_allowed;
    use url::Url;

    #[test]
    fn rejects_https_to_non_local_http_downgrade() {
        let previous = Url::parse("https://example.test/subscription").unwrap();
        let next = Url::parse("http://example.test/subscription").unwrap();
        assert!(!redirect_is_allowed(Some(&previous), &next));
    }

    #[test]
    fn permits_localhost_https_to_http_development_downgrade() {
        let previous = Url::parse("https://localhost/subscription").unwrap();
        let next = Url::parse("http://127.0.0.1/subscription").unwrap();
        assert!(redirect_is_allowed(Some(&previous), &next));
    }
}
