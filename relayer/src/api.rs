use crate::evaluator::{EvaluationInput, SemanticEvaluator};
use crate::solana::{
    build_approve_pending_ix, build_escrow_payment_ix, build_execute_payment_ix,
    build_reject_pending_ix, derive_pending_pda, derive_policy_pda, derive_vault_pda, ChainGateway,
    SolanaRpcClient, TxOutcome,
};
use axum::extract::{DefaultBodyLimit, Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use solana_sdk::pubkey::Pubkey;
use solana_sdk::signature::{Keypair, Signer};
use std::collections::{HashMap, VecDeque};
use std::str::FromStr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::Mutex;
use tower_http::cors::CorsLayer;

const MAX_OWNER_LOCK_ENTRIES: usize = 4096;
const MAX_IDEMPOTENCY_ENTRIES: usize = 512;
const IDEMPOTENCY_TTL: Duration = Duration::from_secs(300);
const DEFAULT_RATE_LIMIT_RPM: u32 = 300;
const RATE_LIMIT_WINDOW: Duration = Duration::from_secs(60);
const MAX_AUDIT_EVENTS: usize = 50;

#[derive(Clone, PartialEq, Eq)]
struct IdempotencyFingerprint {
    recipient: Pubkey,
    amount_lamports: u64,
    user_intent: String,
}

enum IdempotencyLookup {
    Hit(PayResponse),
    Conflict,
    Miss,
}

struct IdempotencyEntry {
    fingerprint: IdempotencyFingerprint,
    response: PayResponse,
    inserted_at: Instant,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEvent {
    pub timestamp_ms: u64,
    pub owner_pubkey: String,
    pub recipient: String,
    pub amount_lamports: u64,
    pub status: String,
    pub reason_code: u8,
    pub reason_label: String,
    pub confidence_bps: u16,
    pub evaluator_latency_ms: u64,
    pub total_latency_ms: u64,
    pub tx_signature: Option<String>,
    pub pending_pda: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct EventsResponse {
    pub events: Vec<AuditEvent>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct MetricsResponse {
    pub ok: bool,
    pub total_requests: u64,
    pub executed_count: u64,
    pub escrowed_count: u64,
    pub blocked_onchain_count: u64,
    pub idempotency_cache_size: usize,
}

pub struct AppState {
    pub gateway: Arc<dyn ChainGateway>,
    pub guardian: Arc<Keypair>,
    pub demo_owner: Arc<Keypair>,
    pub evaluator: Arc<dyn SemanticEvaluator>,
    pub evaluator_model: String,
    pub relayer_api_key: Option<String>,
    owner_locks: Mutex<HashMap<Pubkey, Arc<Mutex<()>>>>,
    idempotency_cache: Mutex<HashMap<(Pubkey, String), IdempotencyEntry>>,
    rate_limit_rpm: u32,
    rate_limit_timestamps: Mutex<VecDeque<Instant>>,
    events: Mutex<VecDeque<AuditEvent>>,
    total_requests: AtomicU64,
    executed_count: AtomicU64,
    escrowed_count: AtomicU64,
    blocked_onchain_count: AtomicU64,
}

impl AppState {
    pub fn new(
        rpc: SolanaRpcClient,
        guardian: Keypair,
        evaluator: Arc<dyn SemanticEvaluator>,
        evaluator_model: String,
        relayer_api_key: Option<String>,
    ) -> Self {
        Self::with_gateway(
            Arc::new(rpc),
            guardian,
            evaluator,
            evaluator_model,
            relayer_api_key,
        )
    }

    pub fn with_rate_limit(
        rpc: SolanaRpcClient,
        guardian: Keypair,
        evaluator: Arc<dyn SemanticEvaluator>,
        evaluator_model: String,
        relayer_api_key: Option<String>,
        rate_limit_rpm: u32,
    ) -> Self {
        Self::with_gateway_and_rate_limit(
            Arc::new(rpc),
            guardian,
            evaluator,
            evaluator_model,
            relayer_api_key,
            rate_limit_rpm,
        )
    }

    pub fn with_gateway(
        gateway: Arc<dyn ChainGateway>,
        guardian: Keypair,
        evaluator: Arc<dyn SemanticEvaluator>,
        evaluator_model: String,
        relayer_api_key: Option<String>,
    ) -> Self {
        let rate_limit_rpm = std::env::var("RATE_LIMIT_RPM")
            .ok()
            .and_then(|v| v.trim().parse::<u32>().ok())
            .unwrap_or(DEFAULT_RATE_LIMIT_RPM);

        Self::with_gateway_and_rate_limit(
            gateway,
            guardian,
            evaluator,
            evaluator_model,
            relayer_api_key,
            rate_limit_rpm,
        )
    }

    pub fn with_gateway_and_rate_limit(
        gateway: Arc<dyn ChainGateway>,
        guardian: Keypair,
        evaluator: Arc<dyn SemanticEvaluator>,
        evaluator_model: String,
        relayer_api_key: Option<String>,
        rate_limit_rpm: u32,
    ) -> Self {
        let cleaned_api_key = relayer_api_key
            .map(|k| k.trim().to_string())
            .filter(|k| !k.is_empty());
        let guardian_arc = Arc::new(guardian);
        let demo_owner_arc = Arc::clone(&guardian_arc);

        Self {
            gateway,
            guardian: guardian_arc,
            demo_owner: demo_owner_arc,
            evaluator,
            evaluator_model,
            relayer_api_key: cleaned_api_key,
            owner_locks: Mutex::new(HashMap::new()),
            idempotency_cache: Mutex::new(HashMap::new()),
            rate_limit_rpm,
            rate_limit_timestamps: Mutex::new(VecDeque::new()),
            events: Mutex::new(VecDeque::with_capacity(MAX_AUDIT_EVENTS)),
            total_requests: AtomicU64::new(0),
            executed_count: AtomicU64::new(0),
            escrowed_count: AtomicU64::new(0),
            blocked_onchain_count: AtomicU64::new(0),
        }
    }

    pub fn with_demo_owner(mut self, demo_owner: Keypair) -> Self {
        self.demo_owner = Arc::new(demo_owner);
        self
    }

    async fn owner_lock(&self, owner: Pubkey) -> Arc<Mutex<()>> {
        let mut map = self.owner_locks.lock().await;
        if map.len() >= MAX_OWNER_LOCK_ENTRIES && !map.contains_key(&owner) {
            map.retain(|_, lock| Arc::strong_count(lock) > 1);
        }
        Arc::clone(
            map.entry(owner)
                .or_insert_with(|| Arc::new(Mutex::new(()))),
        )
    }

    async fn check_rate_limit(&self) -> bool {
        if self.rate_limit_rpm == 0 {
            return true;
        }
        let now = Instant::now();
        let mut window = self.rate_limit_timestamps.lock().await;
        while window
            .front()
            .is_some_and(|ts| now.duration_since(*ts) >= RATE_LIMIT_WINDOW)
        {
            window.pop_front();
        }
        if window.len() >= self.rate_limit_rpm as usize {
            return false;
        }
        window.push_back(now);
        true
    }

    async fn lookup_idempotency(
        &self,
        owner: Pubkey,
        key: &str,
        fingerprint: &IdempotencyFingerprint,
    ) -> IdempotencyLookup {
        let mut cache = self.idempotency_cache.lock().await;
        let cache_key = (owner, key.to_string());
        if let Some(entry) = cache.get(&cache_key) {
            if entry.inserted_at.elapsed() < IDEMPOTENCY_TTL {
                if &entry.fingerprint == fingerprint {
                    return IdempotencyLookup::Hit(entry.response.clone());
                }
                return IdempotencyLookup::Conflict;
            }
            cache.remove(&cache_key);
        }
        IdempotencyLookup::Miss
    }

    async fn put_cached_idempotency(
        &self,
        owner: Pubkey,
        key: &str,
        fingerprint: IdempotencyFingerprint,
        response: PayResponse,
    ) {
        let mut cache = self.idempotency_cache.lock().await;
        cache.retain(|_, entry| entry.inserted_at.elapsed() < IDEMPOTENCY_TTL);
        let cache_key = (owner, key.to_string());
        if cache.len() >= MAX_IDEMPOTENCY_ENTRIES && !cache.contains_key(&cache_key) {
            if let Some(oldest_key) = cache
                .iter()
                .min_by_key(|(_, entry)| entry.inserted_at)
                .map(|(k, _)| k.clone())
            {
                cache.remove(&oldest_key);
            }
        }
        cache.insert(
            cache_key,
            IdempotencyEntry {
                fingerprint,
                response,
                inserted_at: Instant::now(),
            },
        );
    }

    async fn record_pay_outcome(
        &self,
        owner: Pubkey,
        recipient: Pubkey,
        amount_lamports: u64,
        idempotency: Option<(&str, IdempotencyFingerprint)>,
        response: &PayResponse,
    ) {
        if let Some((key, fingerprint)) = idempotency {
            self.put_cached_idempotency(owner, key, fingerprint, response.clone())
                .await;
        }

        self.total_requests.fetch_add(1, Ordering::Relaxed);
        match response.status.as_str() {
            "executed" => {
                self.executed_count.fetch_add(1, Ordering::Relaxed);
            }
            "escrowed" => {
                self.escrowed_count.fetch_add(1, Ordering::Relaxed);
            }
            "blocked_onchain" => {
                self.blocked_onchain_count.fetch_add(1, Ordering::Relaxed);
            }
            _ => {}
        }

        let timestamp_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;

        let event = AuditEvent {
            timestamp_ms,
            owner_pubkey: owner.to_string(),
            recipient: recipient.to_string(),
            amount_lamports,
            status: response.status.clone(),
            reason_code: response.reason_code,
            reason_label: response.reason_label.clone(),
            confidence_bps: response.confidence_bps,
            evaluator_latency_ms: response.evaluator_latency_ms,
            total_latency_ms: response.total_latency_ms,
            tx_signature: response.tx_signature.clone(),
            pending_pda: response.pending_pda.clone(),
        };

        self.push_audit_event(event).await;
    }

    async fn push_audit_event(&self, event: AuditEvent) {
        let mut events = self.events.lock().await;
        if events.len() >= MAX_AUDIT_EVENTS {
            events.pop_back();
        }
        events.push_front(event);
    }
}

#[derive(Serialize)]
pub struct HealthResponse {
    pub ok: bool,
    pub program_id: String,
    pub guardian_pubkey: String,
    pub demo_owner_pubkey: String,
    pub evaluator_model: String,
}

#[derive(Serialize)]
pub struct PolicyInfoResponse {
    pub owner_pubkey: String,
    pub policy_pda: String,
    pub vault_pda: String,
    pub initialized: bool,
    pub vault_balance_lamports: u64,
    pub guardian: Option<String>,
    pub guardian_matches_relayer: bool,
    pub max_per_tx_lamports: Option<u64>,
    pub daily_limit_lamports: Option<u64>,
    pub spent_today_lamports: Option<u64>,
    pub window_start_ts: Option<i64>,
    pub nonce: Option<u64>,
    pub paused: Option<bool>,
}

#[derive(Deserialize)]
pub struct PayRequest {
    pub owner_pubkey: String,
    pub recipient: String,
    pub amount_lamports: u64,
    pub user_intent: String,
    #[serde(default)]
    pub merchant_context: String,
    #[serde(default)]
    pub raw_tool_payload: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PayResponse {
    pub status: String,
    pub tx_signature: Option<String>,
    pub explorer_url: Option<String>,
    pub pending_pda: Option<String>,
    pub reason_code: u8,
    pub reason_label: String,
    pub reason_text: String,
    pub confidence_bps: u16,
    pub evaluator_latency_ms: u64,
    pub total_latency_ms: u64,
}

#[derive(Deserialize)]
pub struct ResolvePendingRequest {
    pub pending_pda: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvePendingResponse {
    pub status: String,
    pub tx_signature: String,
    pub explorer_url: String,
}

#[derive(Serialize)]
struct ErrorResponse {
    error: String,
}

pub fn build_router(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/health", get(health_handler))
        .route("/policy/{owner_pubkey}", get(policy_handler))
        .route("/pay", post(pay_handler))
        .route("/approve", post(approve_handler))
        .route("/reject", post(reject_handler))
        .route("/events", get(events_handler))
        .route("/metrics", get(metrics_handler))
        .layer(DefaultBodyLimit::max(64 * 1024))
        .layer(CorsLayer::permissive())
        .with_state(state)
}

async fn health_handler(State(state): State<Arc<AppState>>) -> Json<HealthResponse> {
    Json(HealthResponse {
        ok: true,
        program_id: state.gateway.program_id().to_string(),
        guardian_pubkey: state.guardian.pubkey().to_string(),
        demo_owner_pubkey: state.demo_owner.pubkey().to_string(),
        evaluator_model: state.evaluator_model.clone(),
    })
}

async fn events_handler(State(state): State<Arc<AppState>>) -> Json<EventsResponse> {
    let events = state.events.lock().await;
    Json(EventsResponse {
        events: events.iter().cloned().collect(),
    })
}

async fn metrics_handler(State(state): State<Arc<AppState>>) -> Json<MetricsResponse> {
    let idempotency_cache_size = {
        let mut cache = state.idempotency_cache.lock().await;
        cache.retain(|_, entry| entry.inserted_at.elapsed() < IDEMPOTENCY_TTL);
        cache.len()
    };

    Json(MetricsResponse {
        ok: true,
        total_requests: state.total_requests.load(Ordering::Relaxed),
        executed_count: state.executed_count.load(Ordering::Relaxed),
        escrowed_count: state.escrowed_count.load(Ordering::Relaxed),
        blocked_onchain_count: state.blocked_onchain_count.load(Ordering::Relaxed),
        idempotency_cache_size,
    })
}

async fn policy_handler(
    State(state): State<Arc<AppState>>,
    Path(owner_str): Path<String>,
) -> Response {
    let owner_pubkey = match Pubkey::from_str(owner_str.trim()) {
        Ok(pk) => pk,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "Invalid owner_pubkey Base58 address".to_string(),
                }),
            )
                .into_response();
        }
    };

    let program_id = state.gateway.program_id();
    let (policy_pda, _) = derive_policy_pda(&owner_pubkey, &program_id);
    let (vault_pda, _) = derive_vault_pda(&owner_pubkey, &program_id);

    let (policy_res, balance_res) = tokio::join!(
        state.gateway.fetch_vault_policy(&policy_pda),
        state.gateway.get_balance(&vault_pda)
    );

    let policy_opt = match policy_res {
        Ok(p) => p,
        Err(err) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: format!("Failed to fetch VaultPolicy from Devnet RPC: {err}"),
                }),
            )
                .into_response();
        }
    };

    let vault_balance_lamports = match balance_res {
        Ok(b) => b,
        Err(err) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: format!("Failed to fetch Vault balance from Devnet RPC: {err}"),
                }),
            )
                .into_response();
        }
    };

    let relayer_guardian = state.guardian.pubkey();
    let response = match policy_opt {
        Some(policy) => PolicyInfoResponse {
            owner_pubkey: owner_pubkey.to_string(),
            policy_pda: policy_pda.to_string(),
            vault_pda: vault_pda.to_string(),
            initialized: true,
            vault_balance_lamports,
            guardian: Some(policy.guardian.to_string()),
            guardian_matches_relayer: policy.guardian == relayer_guardian,
            max_per_tx_lamports: Some(policy.max_per_tx_lamports),
            daily_limit_lamports: Some(policy.daily_limit_lamports),
            spent_today_lamports: Some(policy.spent_today_lamports),
            window_start_ts: Some(policy.window_start_ts),
            nonce: Some(policy.nonce),
            paused: Some(policy.paused),
        },
        None => PolicyInfoResponse {
            owner_pubkey: owner_pubkey.to_string(),
            policy_pda: policy_pda.to_string(),
            vault_pda: vault_pda.to_string(),
            initialized: false,
            vault_balance_lamports,
            guardian: None,
            guardian_matches_relayer: false,
            max_per_tx_lamports: None,
            daily_limit_lamports: None,
            spent_today_lamports: None,
            window_start_ts: None,
            nonce: None,
            paused: None,
        },
    };

    (StatusCode::OK, Json(response)).into_response()
}

async fn pay_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<PayRequest>,
) -> Response {
    let total_start = Instant::now();

    if let Some(expected_key) = &state.relayer_api_key {
        let provided = headers
            .get("x-relayer-key")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !constant_time_eq_str(expected_key, provided) {
            return (
                StatusCode::UNAUTHORIZED,
                Json(ErrorResponse {
                    error: "Unauthorized: missing or invalid x-relayer-key".to_string(),
                }),
            )
                .into_response();
        }
    }

    if !state.check_rate_limit().await {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            Json(ErrorResponse {
                error: "Rate limit exceeded".to_string(),
            }),
        )
            .into_response();
    }

    let owner_pubkey = match Pubkey::from_str(req.owner_pubkey.trim()) {
        Ok(pk) => pk,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "Invalid owner_pubkey Base58 address".to_string(),
                }),
            )
                .into_response();
        }
    };

    let recipient_pubkey = match Pubkey::from_str(req.recipient.trim()) {
        Ok(pk) => pk,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "Invalid recipient Base58 address".to_string(),
                }),
            )
                .into_response();
        }
    };

    let program_id = state.gateway.program_id();
    let (policy_pda, _) = derive_policy_pda(&owner_pubkey, &program_id);
    let (vault_pda, _) = derive_vault_pda(&owner_pubkey, &program_id);
    if recipient_pubkey == policy_pda || recipient_pubkey == vault_pda {
        return (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Recipient cannot alias the owner's vault_pda or policy_pda".to_string(),
            }),
        )
            .into_response();
    }

    let idempotency_key = headers
        .get("x-idempotency-key")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);

    let fingerprint = IdempotencyFingerprint {
        recipient: recipient_pubkey,
        amount_lamports: req.amount_lamports,
        user_intent: req.user_intent.clone(),
    };

    if let Some(ref key) = idempotency_key {
        match state.lookup_idempotency(owner_pubkey, key, &fingerprint).await {
            IdempotencyLookup::Hit(cached) => {
                return (StatusCode::OK, Json(cached)).into_response();
            }
            IdempotencyLookup::Conflict => {
                return idempotency_conflict_response();
            }
            IdempotencyLookup::Miss => {}
        }
    }

    let eval_input = EvaluationInput {
        recipient: recipient_pubkey.to_string(),
        amount_lamports: req.amount_lamports,
        user_intent: req.user_intent,
        merchant_context: req.merchant_context,
        raw_tool_payload: req.raw_tool_payload,
    };

    let verdict = state.evaluator.evaluate(&eval_input).await;

    if req.amount_lamports == 0 {
        let resp = PayResponse {
            status: "blocked_onchain".to_string(),
            tx_signature: None,
            explorer_url: None,
            pending_pda: None,
            reason_code: verdict.reason_code,
            reason_label: "INVALID_AMOUNT".to_string(),
            reason_text: "Amount must be greater than zero.".to_string(),
            confidence_bps: verdict.confidence_bps,
            evaluator_latency_ms: verdict.evaluator_latency_ms,
            total_latency_ms: total_start.elapsed().as_millis() as u64,
        };
        state
            .record_pay_outcome(
                owner_pubkey,
                recipient_pubkey,
                req.amount_lamports,
                idempotency_key
                    .as_deref()
                    .map(|k| (k, fingerprint.clone())),
                &resp,
            )
            .await;
        return (StatusCode::OK, Json(resp)).into_response();
    }

    // Serialize per-owner transactions so concurrent requests do not collide on `policy.nonce`.
    let owner_mutex = state.owner_lock(owner_pubkey).await;
    let _owner_guard = owner_mutex.lock().await;

    if let Some(ref key) = idempotency_key {
        match state.lookup_idempotency(owner_pubkey, key, &fingerprint).await {
            IdempotencyLookup::Hit(cached) => {
                return (StatusCode::OK, Json(cached)).into_response();
            }
            IdempotencyLookup::Conflict => {
                return idempotency_conflict_response();
            }
            IdempotencyLookup::Miss => {}
        }
    }

    let policy = match state.gateway.fetch_vault_policy(&policy_pda).await {
        Ok(Some(p)) => p,
        Ok(None) => {
            let resp = PayResponse {
                status: "blocked_onchain".to_string(),
                tx_signature: None,
                explorer_url: None,
                pending_pda: None,
                reason_code: verdict.reason_code,
                reason_label: "POLICY_NOT_INITIALIZED".to_string(),
                reason_text:
                    "VaultPolicy PDA is not initialized on Solana Devnet for this owner_pubkey."
                        .to_string(),
                confidence_bps: verdict.confidence_bps,
                evaluator_latency_ms: verdict.evaluator_latency_ms,
                total_latency_ms: total_start.elapsed().as_millis() as u64,
            };
            state
                .record_pay_outcome(
                    owner_pubkey,
                    recipient_pubkey,
                    req.amount_lamports,
                    idempotency_key
                        .as_deref()
                        .map(|k| (k, fingerprint.clone())),
                    &resp,
                )
                .await;
            return (StatusCode::OK, Json(resp)).into_response();
        }
        Err(err) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: format!("Solana RPC error fetching VaultPolicy: {err}"),
                }),
            )
                .into_response();
        }
    };

    let guardian_pubkey = state.guardian.pubkey();
    let (ix, pending_pda_opt, target_status) = if verdict.reason_code == 0 {
        (
            build_execute_payment_ix(
                &program_id,
                &guardian_pubkey,
                &policy_pda,
                &vault_pda,
                &recipient_pubkey,
                req.amount_lamports,
            ),
            None,
            "executed",
        )
    } else {
        let (pending_pda, _) = derive_pending_pda(&policy_pda, policy.nonce, &program_id);
        (
            build_escrow_payment_ix(
                &program_id,
                &guardian_pubkey,
                &policy_pda,
                &vault_pda,
                &pending_pda,
                &recipient_pubkey,
                req.amount_lamports,
                verdict.reason_code,
                verdict.confidence_bps,
            ),
            Some(pending_pda.to_string()),
            "escrowed",
        )
    };

    match state
        .gateway
        .simulate_and_send_tx(ix, &guardian_pubkey, &[state.guardian.as_ref()])
        .await
    {
        Ok(TxOutcome::Confirmed { signature }) => {
            let resp = PayResponse {
                status: target_status.to_string(),
                explorer_url: Some(format!(
                    "https://explorer.solana.com/tx/{signature}?cluster=devnet"
                )),
                tx_signature: Some(signature),
                pending_pda: pending_pda_opt,
                reason_code: verdict.reason_code,
                reason_label: verdict.reason_label,
                reason_text: verdict.reason_text,
                confidence_bps: verdict.confidence_bps,
                evaluator_latency_ms: verdict.evaluator_latency_ms,
                total_latency_ms: total_start.elapsed().as_millis() as u64,
            };
            state
                .record_pay_outcome(
                    owner_pubkey,
                    recipient_pubkey,
                    req.amount_lamports,
                    idempotency_key
                        .as_deref()
                        .map(|k| (k, fingerprint.clone())),
                    &resp,
                )
                .await;
            (StatusCode::OK, Json(resp)).into_response()
        }
        Ok(TxOutcome::BlockedOnChain {
            reason_label,
            reason_text,
            ..
        }) => {
            let resp = PayResponse {
                status: "blocked_onchain".to_string(),
                tx_signature: None,
                explorer_url: None,
                pending_pda: None,
                reason_code: verdict.reason_code,
                reason_label,
                reason_text,
                confidence_bps: verdict.confidence_bps,
                evaluator_latency_ms: verdict.evaluator_latency_ms,
                total_latency_ms: total_start.elapsed().as_millis() as u64,
            };
            state
                .record_pay_outcome(
                    owner_pubkey,
                    recipient_pubkey,
                    req.amount_lamports,
                    idempotency_key
                        .as_deref()
                        .map(|k| (k, fingerprint.clone())),
                    &resp,
                )
                .await;
            (StatusCode::OK, Json(resp)).into_response()
        }
        Err(err) => (
            StatusCode::BAD_GATEWAY,
            Json(ErrorResponse {
                error: format!("Solana RPC execution error: {err}"),
            }),
        )
            .into_response(),
    }
}

async fn approve_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<ResolvePendingRequest>,
) -> Response {
    resolve_pending_handler(state, headers, req, true).await
}

async fn reject_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<ResolvePendingRequest>,
) -> Response {
    resolve_pending_handler(state, headers, req, false).await
}

async fn resolve_pending_handler(
    state: Arc<AppState>,
    headers: HeaderMap,
    req: ResolvePendingRequest,
    is_approve: bool,
) -> Response {
    let total_start = Instant::now();

    if let Some(expected_key) = &state.relayer_api_key {
        let provided = headers
            .get("x-relayer-key")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !constant_time_eq_str(expected_key, provided) {
            return (
                StatusCode::UNAUTHORIZED,
                Json(ErrorResponse {
                    error: "Unauthorized: missing or invalid x-relayer-key".to_string(),
                }),
            )
                .into_response();
        }
    }

    if !state.check_rate_limit().await {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            Json(ErrorResponse {
                error: "Rate limit exceeded".to_string(),
            }),
        )
            .into_response();
    }

    let pending_pda = match Pubkey::from_str(req.pending_pda.trim()) {
        Ok(pk) => pk,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "Invalid pending_pda Base58 address".to_string(),
                }),
            )
                .into_response();
        }
    };

    let program_id = state.gateway.program_id();
    let owner_pubkey = state.demo_owner.pubkey();
    let (policy_pda, _) = derive_policy_pda(&owner_pubkey, &program_id);
    let (vault_pda, _) = derive_vault_pda(&owner_pubkey, &program_id);

    let owner_mutex = state.owner_lock(owner_pubkey).await;
    let _owner_guard = owner_mutex.lock().await;

    let (policy_res, pending_res) = tokio::join!(
        state.gateway.fetch_vault_policy(&policy_pda),
        state.gateway.fetch_pending_payment(&pending_pda)
    );

    let policy = match policy_res {
        Ok(Some(p)) => p,
        Ok(None) => {
            return (
                StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "VaultPolicy PDA is not initialized for configured demo owner"
                        .to_string(),
                }),
            )
                .into_response();
        }
        Err(err) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: format!("Solana RPC error fetching VaultPolicy: {err}"),
                }),
            )
                .into_response();
        }
    };

    let pending = match pending_res {
        Ok(Some(p)) => p,
        Ok(None) => {
            return (
                StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "PendingPayment PDA not found or already resolved".to_string(),
                }),
            )
                .into_response();
        }
        Err(err) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: format!("Solana RPC error fetching PendingPayment: {err}"),
                }),
            )
                .into_response();
        }
    };

    let (expected_pending_pda, _) = derive_pending_pda(&policy_pda, pending.nonce, &program_id);
    if pending.policy != policy_pda || expected_pending_pda != pending_pda {
        return (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "PendingPayment PDA does not belong to configured demo owner policy"
                    .to_string(),
            }),
        )
            .into_response();
    }

    let (ix, status_label, audit_label) = if is_approve {
        (
            build_approve_pending_ix(
                &program_id,
                &owner_pubkey,
                &policy_pda,
                &policy.guardian,
                &pending_pda,
                &pending.recipient,
            ),
            "approved",
            "OWNER_APPROVED",
        )
    } else {
        (
            build_reject_pending_ix(
                &program_id,
                &owner_pubkey,
                &policy_pda,
                &vault_pda,
                &policy.guardian,
                &pending_pda,
            ),
            "rejected",
            "OWNER_REJECTED",
        )
    };

    match state
        .gateway
        .simulate_and_send_tx(ix, &owner_pubkey, &[state.demo_owner.as_ref()])
        .await
    {
        Ok(TxOutcome::Confirmed { signature }) => {
            let timestamp_ms = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            state
                .push_audit_event(AuditEvent {
                    timestamp_ms,
                    owner_pubkey: owner_pubkey.to_string(),
                    recipient: pending.recipient.to_string(),
                    amount_lamports: pending.amount_lamports,
                    status: status_label.to_string(),
                    reason_code: pending.reason_code,
                    reason_label: audit_label.to_string(),
                    confidence_bps: pending.confidence_bps,
                    evaluator_latency_ms: 0,
                    total_latency_ms: total_start.elapsed().as_millis() as u64,
                    tx_signature: Some(signature.clone()),
                    pending_pda: Some(pending_pda.to_string()),
                })
                .await;

            let resp = ResolvePendingResponse {
                status: status_label.to_string(),
                explorer_url: format!("https://explorer.solana.com/tx/{signature}?cluster=devnet"),
                tx_signature: signature,
            };
            (StatusCode::OK, Json(resp)).into_response()
        }
        Ok(TxOutcome::BlockedOnChain {
            reason_label,
            reason_text,
            ..
        }) => (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(ErrorResponse {
                error: format!("{reason_label}: {reason_text}"),
            }),
        )
            .into_response(),
        Err(err) => (
            StatusCode::BAD_GATEWAY,
            Json(ErrorResponse {
                error: format!("Solana RPC execution error: {err}"),
            }),
        )
            .into_response(),
    }
}

fn idempotency_conflict_response() -> Response {
    (
        StatusCode::CONFLICT,
        Json(ErrorResponse {
            error: "Idempotency key already used with different payment parameters".to_string(),
        }),
    )
        .into_response()
}

fn constant_time_eq_str(a: &str, b: &str) -> bool {
    let a_bytes = a.as_bytes();
    let b_bytes = b.as_bytes();
    let max_len = a_bytes.len().max(b_bytes.len());
    let mut diff = a_bytes.len() ^ b_bytes.len();
    for i in 0..max_len {
        let ba = a_bytes.get(i).copied().unwrap_or(0);
        let bb = b_bytes.get(i).copied().unwrap_or(0);
        diff |= usize::from(ba ^ bb);
    }
    diff == 0
}
