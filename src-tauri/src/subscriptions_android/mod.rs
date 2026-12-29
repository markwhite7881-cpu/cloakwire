//! Subscription service. See [service::SubscriptionService] for the
//! public surface and [model] for the data shapes.

// Both clients consume the same provider formats, header policy and limits.
#[path = "../subscriptions/classify.rs"]
pub mod classify;
#[path = "../subscriptions/http.rs"]
pub mod http;
pub mod hwid;
#[path = "../subscriptions/metadata.rs"]
pub mod metadata;
pub mod model;
mod resolver;
pub mod service;
pub mod store;

pub use classify::{classify_payload, ClassifiedChild, ClassifiedPayload};
pub use http::{FetchedPayload, SubscriptionHttpClient};
pub use hwid::{HwidDescription, HwidStore};
pub use metadata::parse_metadata;
pub use model::{
    ActiveChildConfig, ChildProfileSummary, DeviceHwidInfo, EngineKind, ProviderMetadata,
    SubscriptionErrorKind, SubscriptionKind, SubscriptionLinkRef, SubscriptionLinkSummary,
    SubscriptionOutbounds, SubscriptionRecord, SubscriptionSnapshot, SubscriptionSummary,
    SubscriptionUserinfo,
};
pub use service::{
    AddSubscriptionInput, LegacySubscriptionInput, RefreshSubscriptionResult, SubscriptionService,
};
pub use store::SubscriptionStore;
