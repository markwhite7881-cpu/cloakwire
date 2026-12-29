use chrono::{DateTime, Utc};
use reqwest::header::HeaderMap;
use url::Url;

use crate::error::AppResult;

use super::model::{ProviderMetadata, SubscriptionUserinfo};

const MIN_UPDATE_MINUTES: u32 = 15;
const MAX_UPDATE_MINUTES: u32 = 30 * 24 * 60;

pub fn parse_metadata(headers: &HeaderMap) -> AppResult<ProviderMetadata> {
    let profile_title = header_text(headers, "profile-title").and_then(decode_provider_title);
    // Provider convention: Profile-Update-Interval is expressed in hours and may be decimal.
    let update_interval_minutes =
        header_text(headers, "profile-update-interval").and_then(parse_update_interval_minutes);
    let update_interval_hours = update_interval_minutes
        .filter(|minutes| minutes % 60 == 0)
        .map(|minutes| minutes / 60);
    let profile_web_page_url = header_text(headers, "profile-web-page-url").and_then(parse_web_url);
    let support_url = header_text(headers, "support-url").and_then(parse_web_url);
    let userinfo = header_text(headers, "subscription-userinfo")
        .or_else(|| header_text(headers, "x-amz-meta-subscription-userinfo"))
        .and_then(parse_userinfo);

    Ok(ProviderMetadata {
        profile_title,
        update_interval_minutes,
        update_interval_hours,
        profile_web_page_url,
        support_url,
        upload_bytes: userinfo.as_ref().and_then(|value| value.upload),
        download_bytes: userinfo.as_ref().and_then(|value| value.download),
        total_bytes: userinfo.as_ref().and_then(|value| value.total),
        expires_at: userinfo.as_ref().and_then(|value| value.expire),
        userinfo,
    })
}

fn header_text<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    headers.get(name)?.to_str().ok()
}

pub(super) fn decode_provider_title(value: &str) -> Option<String> {
    let title = value.trim();
    let plain = match title.split_once(':') {
        Some((prefix, data)) if prefix.eq_ignore_ascii_case("base64") => {
            String::from_utf8(crate::parser::b64_try(data)?).ok()?
        }
        _ if title.contains('%') => crate::parser::pct_decode(title),
        _ => title.to_owned(),
    };
    let clean = plain.trim();
    if clean.is_empty() || clean.chars().any(char::is_control) {
        return None;
    }
    Some(clean.chars().take(160).collect())
}

fn parse_update_interval_minutes(value: &str) -> Option<u32> {
    let hours = value.trim().parse::<f64>().ok()?;
    if !hours.is_finite() {
        return None;
    }
    let minutes = (hours * 60.0).round();
    if minutes <= f64::from(MIN_UPDATE_MINUTES) {
        Some(MIN_UPDATE_MINUTES)
    } else if minutes >= f64::from(MAX_UPDATE_MINUTES) {
        Some(MAX_UPDATE_MINUTES)
    } else {
        Some(minutes as u32)
    }
}

fn parse_web_url(value: &str) -> Option<String> {
    let url = Url::parse(value.trim()).ok()?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return None;
    }
    Some(url.into())
}

fn parse_userinfo(value: &str) -> Option<SubscriptionUserinfo> {
    let mut userinfo = SubscriptionUserinfo::default();
    for part in value.split(';') {
        let Some((key, raw_value)) = part.trim().split_once('=') else {
            continue;
        };
        match key.trim().to_ascii_lowercase().as_str() {
            "upload" => userinfo.upload = raw_value.trim().parse().ok(),
            "download" => userinfo.download = raw_value.trim().parse().ok(),
            "total" => userinfo.total = raw_value.trim().parse().ok().filter(|n| *n > 0),
            "expire" => {
                userinfo.expire = raw_value
                    .trim()
                    .parse::<i64>()
                    .ok()
                    .filter(|stamp| *stamp > 0)
                    .map(|stamp| {
                        if stamp >= 100_000_000_000 {
                            stamp / 1000
                        } else {
                            stamp
                        }
                    })
                    .and_then(DateTime::<Utc>::from_timestamp_secs)
            }
            _ => {}
        }
    }

    (userinfo != SubscriptionUserinfo::default()).then_some(userinfo)
}

#[cfg(test)]
mod tests {
    use super::parse_metadata;
    use reqwest::header::{HeaderMap, HeaderName, HeaderValue};

    fn headers(values: &[(&str, &str)]) -> HeaderMap {
        let mut headers = HeaderMap::new();
        for (name, value) in values {
            headers.insert(
                HeaderName::from_bytes(name.as_bytes()).unwrap(),
                HeaderValue::from_str(value).unwrap(),
            );
        }
        headers
    }

    #[test]
    fn compat_parses_provider_title_cdn_quota_and_unset_expiry() {
        let info = parse_metadata(&headers(&[
            ("Profile-Title", "Base64: 8J-YgA"),
            (
                "X-Amz-Meta-Subscription-Userinfo",
                "upload=20; total=0; expire=0",
            ),
        ]))
        .unwrap();
        assert_eq!(info.profile_title.as_deref(), Some("😀"));
        assert_eq!(info.upload_bytes, Some(20));
        assert!(info.expires_at.is_none());
        assert!(info.total_bytes.is_none());
        let bad = parse_metadata(&headers(&[("Profile-Title", "base64:%%%")])).unwrap();
        assert_eq!(bad.profile_title, None);
        let first = parse_metadata(&headers(&[
            ("Subscription-Userinfo", "upload=10;expire=0"),
            ("X-Amz-Meta-Subscription-Userinfo", "upload=20"),
        ]))
        .unwrap();
        assert_eq!(first.upload_bytes, Some(10));
        assert!(first.expires_at.is_none());
    }

    #[test]
    fn compat_expiry_accepts_milliseconds_and_title_is_utf8() {
        let info = parse_metadata(&headers(&[
            ("Subscription-Userinfo", "expire=2000000000000"),
            ("Profile-Title", "%D0%A2%D0%B5%D1%81%D1%82"),
        ]))
        .unwrap();
        assert_eq!(info.expires_at.unwrap().timestamp(), 2_000_000_000);
        assert_eq!(info.profile_title.as_deref(), Some("Тест"));
    }

    #[test]
    fn parses_allowlisted_headers_and_userinfo() {
        let metadata = parse_metadata(&headers(&[
            ("Profile-Title", "Cloakwire Demo"),
            ("Profile-Update-Interval", "6"),
            ("Profile-Web-Page-Url", "https://example.test/profile"),
            ("Support-Url", "http://localhost:3000/support"),
            (
                "Subscription-Userinfo",
                "upload=1; download=2; total=100; expire=2000000000",
            ),
            ("Set-Cookie", "secret=never-copy"),
        ]))
        .unwrap();

        assert_eq!(metadata.profile_title.as_deref(), Some("Cloakwire Demo"));
        assert_eq!(metadata.update_interval_minutes, Some(360));
        assert_eq!(metadata.update_interval_hours, Some(6));
        assert_eq!(
            metadata.profile_web_page_url.as_deref(),
            Some("https://example.test/profile")
        );
        assert_eq!(
            metadata.support_url.as_deref(),
            Some("http://localhost:3000/support")
        );
        let userinfo = metadata.userinfo.unwrap();
        assert_eq!(userinfo.upload, Some(1));
        assert_eq!(userinfo.download, Some(2));
        assert_eq!(userinfo.total, Some(100));
        assert_eq!(userinfo.expire.unwrap().timestamp(), 2_000_000_000);
    }

    #[test]
    fn normalizes_decimal_hour_update_intervals_to_minutes() {
        let below_minimum =
            parse_metadata(&headers(&[("Profile-Update-Interval", "0.1")])).unwrap();
        let fifteen_minutes =
            parse_metadata(&headers(&[("Profile-Update-Interval", "0.25")])).unwrap();
        let thirty_minutes =
            parse_metadata(&headers(&[("Profile-Update-Interval", "0.5")])).unwrap();
        let whole_hours = parse_metadata(&headers(&[("Profile-Update-Interval", "6")])).unwrap();
        let above_maximum =
            parse_metadata(&headers(&[("Profile-Update-Interval", "10000")])).unwrap();

        assert_eq!(below_minimum.update_interval_minutes, Some(15));
        assert_eq!(fifteen_minutes.update_interval_minutes, Some(15));
        assert_eq!(thirty_minutes.update_interval_minutes, Some(30));
        assert_eq!(whole_hours.update_interval_minutes, Some(360));
        assert_eq!(above_maximum.update_interval_minutes, Some(43_200));
        assert_eq!(fifteen_minutes.update_interval_hours, None);
        assert_eq!(thirty_minutes.update_interval_hours, None);
        assert_eq!(whole_hours.update_interval_hours, Some(6));
        assert_eq!(above_maximum.update_interval_hours, Some(720));
    }

    #[test]
    fn ignores_non_http_metadata_urls_and_credentials() {
        let metadata = parse_metadata(&headers(&[
            ("Profile-Web-Page-Url", "file:///private/provider.json"),
            ("Support-Url", "https://user:password@example.test/support"),
        ]))
        .unwrap();
        assert_eq!(metadata.profile_web_page_url, None);
        assert_eq!(metadata.support_url, None);
    }

    #[test]
    fn ignores_unknown_and_malformed_userinfo_fields() {
        let metadata = parse_metadata(&headers(&[(
            "Subscription-Userinfo",
            "upload=bad; total=100; token=never-copy",
        )]))
        .unwrap();
        let userinfo = metadata.userinfo.unwrap();
        assert_eq!(userinfo.upload, None);
        assert_eq!(userinfo.total, Some(100));
    }
}
