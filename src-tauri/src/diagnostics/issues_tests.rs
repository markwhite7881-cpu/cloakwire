use super::{issues::*, types::HealthIssue};
#[test]
fn known_runtime_evidence_returns_only_safe_categories() {
    for (raw, expected) in [
        (
            "outbound/vless[node]: reality verification failed",
            HealthIssue::RealityVerification,
        ),
        (
            "tls: failed to verify certificate: x509: certificate signed by unknown authority",
            HealthIssue::TlsVerification,
        ),
        (
            "dns: lookup example.invalid: no such host",
            HealthIssue::Dns,
        ),
        ("proxy authentication required", HealthIssue::Authentication),
        (
            "dial tcp: connect: connection refused",
            HealthIssue::EndpointUnreachable,
        ),
    ] {
        assert_eq!(
            classify_runtime_issue(&format!("{raw} secret-uuid private-subscription-url")),
            Some(expected)
        );
    }
    assert_eq!(
        classify_runtime_issue("unknown secret-uuid private-subscription-url"),
        None
    );
    assert_eq!(
        classify_runtime_issue("a single destination i/o timeout"),
        None,
        "destination timeout is not a global VPN failure"
    );
}
#[test]
fn the_clients_own_diagnostic_handshake_is_not_a_provider_authentication_failure() {
    // sing-box answers the credential-less probe of the private diagnostic
    // inbound with an authentication error. The client must not report it
    // as "the server rejected the authorization".
    for raw in [
        "ERROR inbound/http[cloakwire-private-diagnostic]: process connection from 127.0.0.1:8944: http: authentication failed, no Proxy-Authorization header",
        "ERROR inbound/http[cloakwire-private-diagnostic]: invalid username/password",
    ] {
        assert_eq!(
            classify_runtime_issue(raw),
            None,
            "the private diagnostic inbound is the client's own traffic"
        );
    }
    // A real provider-side rejection is still reported.
    assert_eq!(
        classify_runtime_issue("outbound/vless[node]: invalid user"),
        Some(HealthIssue::Authentication)
    );
}

#[test]
fn reality_failure_never_claims_a_wrong_uuid_and_reports_no_raw_text() {
    let issue = RuntimeIssue::notice("17", HealthIssue::RealityVerification);
    let encoded = serde_json::to_string(&issue).unwrap();
    assert!(encoded.contains("reality_verification"));
    assert!(!encoded.contains("uuid"));
    assert_eq!(issue.severity, IssueSeverity::Notice);
}

#[test]
fn old_notice_is_not_promoted_to_a_new_disconnect_cause() {
    let mut old = super::issues::RuntimeIssue::notice("3", HealthIssue::RealityVerification);
    old.observed_at = (chrono::Utc::now() - chrono::Duration::seconds(61)).to_rfc3339();
    let ended = super::issues::disconnect_issue("3", Some(old));
    assert_eq!(ended.code, HealthIssue::EngineUnavailable);
    assert_eq!(ended.severity, super::issues::IssueSeverity::Connection);
}

#[test]
fn diagnostic_inbound_does_not_hide_outbound_errors() {
    assert_eq!(
        classify_runtime_issue("inbound/http[cloakwire-private-diagnostic]: outbound/vless[node]: reality verification failed"),
        Some(HealthIssue::RealityVerification)
    );
    assert_eq!(
        classify_runtime_issue("outbound/vless[cloakwire-private-diagnostic]: invalid user"),
        Some(HealthIssue::Authentication)
    );
}
