use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use reqwest::Client;
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use solana_sdk::hash::Hash;
use solana_sdk::instruction::{AccountMeta, Instruction};
use solana_sdk::pubkey::Pubkey;
use solana_sdk::signature::Keypair;
use solana_sdk::transaction::Transaction;
use std::future::Future;
use std::path::Path;
use std::pin::Pin;
use std::str::FromStr;
use std::time::Duration;

pub const DEFAULT_PROGRAM_ID: &str = "AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT";
pub const DEFAULT_RPC_URL: &str = "https://api.devnet.solana.com";
pub const SYSTEM_PROGRAM_ID: Pubkey = Pubkey::new_from_array([0u8; 32]);
pub const VAULT_POLICY_SIZE: usize = 115;
pub const PENDING_PAYMENT_SIZE: usize = 100;
const READONLY_RPC_MAX_RETRIES: usize = 2;
const READONLY_RPC_BACKOFF: Duration = Duration::from_millis(120);

pub fn anchor_discriminator(namespace: &str, name: &str) -> [u8; 8] {
    let mut hasher = Sha256::new();
    hasher.update(format!("{namespace}:{name}").as_bytes());
    let digest = hasher.finalize();
    let mut out = [0u8; 8];
    out.copy_from_slice(&digest[..8]);
    out
}

pub fn load_guardian_keypair() -> Result<Keypair, String> {
    for env_name in ["GUARDIAN_SECRET_KEY_BASE58", "GUARDIAN_SECRET_KEY"] {
        if let Ok(raw) = std::env::var(env_name) {
            let trimmed = raw.trim();
            if !trimmed.is_empty() {
                return parse_keypair_secret(trimmed)
                    .map_err(|e| format!("failed to parse {env_name}: {e}"));
            }
        }
    }

    let configured_path = std::env::var("GUARDIAN_KEYPAIR_PATH")
        .unwrap_or_else(|_| "./guardian-devnet.json".to_string());

    let Some(path) = resolve_keypair_file_path(configured_path.trim()) else {
        return Err(format!(
            "guardian keypair file not found at '{configured_path}' (and no GUARDIAN_SECRET_KEY_BASE58 set)"
        ));
    };

    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("failed to read guardian keypair file '{path}': {e}"))?;
    parse_keypair_secret(content.trim())
        .map_err(|e| format!("invalid keypair format in '{path}': {e}"))
}

pub fn load_optional_demo_owner_keypair() -> Result<Option<Keypair>, String> {
    resolve_optional_demo_owner_keypair(
        std::env::var("DEMO_OWNER_SECRET_KEY_BASE58").ok().as_deref(),
        std::env::var("DEMO_OWNER_SECRET_KEY").ok().as_deref(),
        std::env::var("DEMO_OWNER_KEYPAIR_PATH").ok().as_deref(),
    )
}

pub fn resolve_optional_demo_owner_keypair(
    secret_base58: Option<&str>,
    secret_raw: Option<&str>,
    keypair_path: Option<&str>,
) -> Result<Option<Keypair>, String> {
    for (env_name, val_opt) in [
        ("DEMO_OWNER_SECRET_KEY_BASE58", secret_base58),
        ("DEMO_OWNER_SECRET_KEY", secret_raw),
    ] {
        if let Some(raw) = val_opt {
            let trimmed = raw.trim();
            if !trimmed.is_empty() {
                return parse_keypair_secret(trimmed)
                    .map(Some)
                    .map_err(|e| format!("failed to parse {env_name}: {e}"));
            }
        }
    }

    if let Some(raw_path) = keypair_path {
        let configured_path = raw_path.trim();
        if !configured_path.is_empty() {
            let Some(path) = resolve_keypair_file_path(configured_path) else {
                return Err(format!(
                    "demo owner keypair file not found at '{configured_path}'"
                ));
            };
            let content = std::fs::read_to_string(&path)
                .map_err(|e| format!("failed to read demo owner keypair file '{path}': {e}"))?;
            return parse_keypair_secret(content.trim())
                .map(Some)
                .map_err(|e| format!("invalid keypair format in '{path}': {e}"));
        }
    }

    Ok(None)
}

fn resolve_keypair_file_path(configured_path: &str) -> Option<String> {
    if Path::new(configured_path).exists() {
        return Some(configured_path.to_string());
    }
    let stripped = configured_path
        .strip_prefix("./")
        .unwrap_or(configured_path);
    let relayer_prefixed = Path::new("relayer").join(stripped);
    if relayer_prefixed.exists() {
        return Some(relayer_prefixed.to_string_lossy().into_owned());
    }
    None
}

fn parse_keypair_secret(trimmed: &str) -> Result<Keypair, String> {
    let bytes: Vec<u8> = if trimmed.starts_with('[') {
        serde_json::from_str(trimmed).map_err(|_| "malformed JSON byte array".to_string())?
    } else {
        bs58::decode(trimmed)
            .into_vec()
            .map_err(|_| "malformed base58 secret".to_string())?
    };

    match bytes.len() {
        64 => Keypair::try_from(bytes.as_slice())
            .map_err(|_| "64-byte keypair failed Ed25519 validation".to_string()),
        32 => {
            let seed: [u8; 32] = bytes
                .try_into()
                .map_err(|_| "invalid 32-byte seed".to_string())?;
            Ok(Keypair::new_from_array(seed))
        }
        len => Err(format!("expected 32 or 64 secret bytes, got {len}")),
    }
}

pub fn derive_policy_pda(owner: &Pubkey, program_id: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[b"policy", owner.as_ref()], program_id)
}

pub fn derive_vault_pda(owner: &Pubkey, program_id: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[b"vault", owner.as_ref()], program_id)
}

pub fn derive_pending_pda(policy_pda: &Pubkey, nonce: u64, program_id: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(
        &[b"pending", policy_pda.as_ref(), &nonce.to_le_bytes()],
        program_id,
    )
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VaultPolicyState {
    pub owner: Pubkey,
    pub guardian: Pubkey,
    pub max_per_tx_lamports: u64,
    pub daily_limit_lamports: u64,
    pub spent_today_lamports: u64,
    pub window_start_ts: i64,
    pub nonce: u64,
    pub paused: bool,
    pub policy_bump: u8,
    pub vault_bump: u8,
}

impl VaultPolicyState {
    pub fn from_account_data(data: &[u8]) -> Result<Self, String> {
        if data.len() < VAULT_POLICY_SIZE {
            return Err(format!(
                "VaultPolicy account data too short: expected >= {VAULT_POLICY_SIZE} bytes, got {}",
                data.len()
            ));
        }
        let expected_disc = anchor_discriminator("account", "VaultPolicy");
        if data[0..8] != expected_disc {
            return Err("invalid VaultPolicy account discriminator".to_string());
        }

        let owner = read_pubkey(&data[8..40])?;
        let guardian = read_pubkey(&data[40..72])?;
        let max_per_tx_lamports = read_u64_le(&data[72..80])?;
        let daily_limit_lamports = read_u64_le(&data[80..88])?;
        let spent_today_lamports = read_u64_le(&data[88..96])?;
        let window_start_ts = read_i64_le(&data[96..104])?;
        let nonce = read_u64_le(&data[104..112])?;
        let paused = data[112] != 0;
        let policy_bump = data[113];
        let vault_bump = data[114];

        Ok(Self {
            owner,
            guardian,
            max_per_tx_lamports,
            daily_limit_lamports,
            spent_today_lamports,
            window_start_ts,
            nonce,
            paused,
            policy_bump,
            vault_bump,
        })
    }

    pub fn to_account_data(&self) -> [u8; VAULT_POLICY_SIZE] {
        let mut out = [0u8; VAULT_POLICY_SIZE];
        out[0..8].copy_from_slice(&anchor_discriminator("account", "VaultPolicy"));
        out[8..40].copy_from_slice(self.owner.as_ref());
        out[40..72].copy_from_slice(self.guardian.as_ref());
        out[72..80].copy_from_slice(&self.max_per_tx_lamports.to_le_bytes());
        out[80..88].copy_from_slice(&self.daily_limit_lamports.to_le_bytes());
        out[88..96].copy_from_slice(&self.spent_today_lamports.to_le_bytes());
        out[96..104].copy_from_slice(&self.window_start_ts.to_le_bytes());
        out[104..112].copy_from_slice(&self.nonce.to_le_bytes());
        out[112] = u8::from(self.paused);
        out[113] = self.policy_bump;
        out[114] = self.vault_bump;
        out
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingPaymentState {
    pub policy: Pubkey,
    pub recipient: Pubkey,
    pub amount_lamports: u64,
    pub nonce: u64,
    pub reason_code: u8,
    pub confidence_bps: u16,
    pub created_at: i64,
    pub bump: u8,
}

impl PendingPaymentState {
    pub fn from_account_data(data: &[u8]) -> Result<Self, String> {
        if data.len() < PENDING_PAYMENT_SIZE {
            return Err(format!(
                "PendingPayment account data too short: expected >= {PENDING_PAYMENT_SIZE} bytes, got {}",
                data.len()
            ));
        }
        let expected_disc = anchor_discriminator("account", "PendingPayment");
        if data[0..8] != expected_disc {
            return Err("invalid PendingPayment account discriminator".to_string());
        }

        let policy = read_pubkey(&data[8..40])?;
        let recipient = read_pubkey(&data[40..72])?;
        let amount_lamports = read_u64_le(&data[72..80])?;
        let nonce = read_u64_le(&data[80..88])?;
        let reason_code = data[88];
        let confidence_bps = read_u16_le(&data[89..91])?;
        let created_at = read_i64_le(&data[91..99])?;
        let bump = data[99];

        Ok(Self {
            policy,
            recipient,
            amount_lamports,
            nonce,
            reason_code,
            confidence_bps,
            created_at,
            bump,
        })
    }

    pub fn to_account_data(&self) -> [u8; PENDING_PAYMENT_SIZE] {
        let mut out = [0u8; PENDING_PAYMENT_SIZE];
        out[0..8].copy_from_slice(&anchor_discriminator("account", "PendingPayment"));
        out[8..40].copy_from_slice(self.policy.as_ref());
        out[40..72].copy_from_slice(self.recipient.as_ref());
        out[72..80].copy_from_slice(&self.amount_lamports.to_le_bytes());
        out[80..88].copy_from_slice(&self.nonce.to_le_bytes());
        out[88] = self.reason_code;
        out[89..91].copy_from_slice(&self.confidence_bps.to_le_bytes());
        out[91..99].copy_from_slice(&self.created_at.to_le_bytes());
        out[99] = self.bump;
        out
    }
}

fn read_u16_le(slice: &[u8]) -> Result<u16, String> {
    let arr: [u8; 2] = slice
        .try_into()
        .map_err(|_| "invalid u16 slice length".to_string())?;
    Ok(u16::from_le_bytes(arr))
}

fn read_pubkey(slice: &[u8]) -> Result<Pubkey, String> {
    let arr: [u8; 32] = slice
        .try_into()
        .map_err(|_| "invalid pubkey slice length".to_string())?;
    Ok(Pubkey::new_from_array(arr))
}

fn read_u64_le(slice: &[u8]) -> Result<u64, String> {
    let arr: [u8; 8] = slice
        .try_into()
        .map_err(|_| "invalid u64 slice length".to_string())?;
    Ok(u64::from_le_bytes(arr))
}

fn read_i64_le(slice: &[u8]) -> Result<i64, String> {
    let arr: [u8; 8] = slice
        .try_into()
        .map_err(|_| "invalid i64 slice length".to_string())?;
    Ok(i64::from_le_bytes(arr))
}

pub fn build_execute_payment_ix(
    program_id: &Pubkey,
    guardian: &Pubkey,
    policy_pda: &Pubkey,
    vault_pda: &Pubkey,
    recipient: &Pubkey,
    amount_lamports: u64,
) -> Instruction {
    let mut data = Vec::with_capacity(16);
    data.extend_from_slice(&anchor_discriminator("global", "execute_payment"));
    data.extend_from_slice(&amount_lamports.to_le_bytes());

    Instruction {
        program_id: *program_id,
        accounts: vec![
            AccountMeta::new(*guardian, true),
            AccountMeta::new(*policy_pda, false),
            AccountMeta::new(*vault_pda, false),
            AccountMeta::new(*recipient, false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM_ID, false),
        ],
        data,
    }
}

#[allow(clippy::too_many_arguments)]
pub fn build_escrow_payment_ix(
    program_id: &Pubkey,
    guardian: &Pubkey,
    policy_pda: &Pubkey,
    vault_pda: &Pubkey,
    pending_pda: &Pubkey,
    recipient: &Pubkey,
    amount_lamports: u64,
    reason_code: u8,
    confidence_bps: u16,
) -> Instruction {
    let mut data = Vec::with_capacity(19);
    data.extend_from_slice(&anchor_discriminator("global", "escrow_payment"));
    data.extend_from_slice(&amount_lamports.to_le_bytes());
    data.push(reason_code);
    data.extend_from_slice(&confidence_bps.to_le_bytes());

    Instruction {
        program_id: *program_id,
        accounts: vec![
            AccountMeta::new(*guardian, true),
            AccountMeta::new(*policy_pda, false),
            AccountMeta::new(*vault_pda, false),
            AccountMeta::new(*pending_pda, false),
            AccountMeta::new_readonly(*recipient, false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM_ID, false),
        ],
        data,
    }
}

pub fn build_initialize_policy_ix(
    program_id: &Pubkey,
    owner: &Pubkey,
    policy_pda: &Pubkey,
    vault_pda: &Pubkey,
    max_per_tx_lamports: u64,
    daily_limit_lamports: u64,
    guardian: &Pubkey,
) -> Instruction {
    let mut data = Vec::with_capacity(56);
    data.extend_from_slice(&anchor_discriminator("global", "initialize_policy"));
    data.extend_from_slice(&max_per_tx_lamports.to_le_bytes());
    data.extend_from_slice(&daily_limit_lamports.to_le_bytes());
    data.extend_from_slice(guardian.as_ref());

    Instruction {
        program_id: *program_id,
        accounts: vec![
            AccountMeta::new(*owner, true),
            AccountMeta::new(*policy_pda, false),
            AccountMeta::new_readonly(*vault_pda, false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM_ID, false),
        ],
        data,
    }
}

pub fn build_deposit_ix(
    program_id: &Pubkey,
    owner: &Pubkey,
    policy_pda: &Pubkey,
    vault_pda: &Pubkey,
    amount_lamports: u64,
) -> Instruction {
    let mut data = Vec::with_capacity(16);
    data.extend_from_slice(&anchor_discriminator("global", "deposit"));
    data.extend_from_slice(&amount_lamports.to_le_bytes());

    Instruction {
        program_id: *program_id,
        accounts: vec![
            AccountMeta::new(*owner, true),
            AccountMeta::new_readonly(*policy_pda, false),
            AccountMeta::new(*vault_pda, false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM_ID, false),
        ],
        data,
    }
}

pub fn build_approve_pending_ix(
    program_id: &Pubkey,
    owner: &Pubkey,
    policy_pda: &Pubkey,
    guardian: &Pubkey,
    pending_pda: &Pubkey,
    recipient: &Pubkey,
) -> Instruction {
    let data = anchor_discriminator("global", "approve_pending").to_vec();

    Instruction {
        program_id: *program_id,
        accounts: vec![
            AccountMeta::new(*owner, true),
            AccountMeta::new_readonly(*policy_pda, false),
            AccountMeta::new(*guardian, false),
            AccountMeta::new(*pending_pda, false),
            AccountMeta::new(*recipient, false),
        ],
        data,
    }
}

pub fn build_reject_pending_ix(
    program_id: &Pubkey,
    owner: &Pubkey,
    policy_pda: &Pubkey,
    vault_pda: &Pubkey,
    guardian: &Pubkey,
    pending_pda: &Pubkey,
) -> Instruction {
    let data = anchor_discriminator("global", "reject_pending").to_vec();

    Instruction {
        program_id: *program_id,
        accounts: vec![
            AccountMeta::new(*owner, true),
            AccountMeta::new(*policy_pda, false),
            AccountMeta::new(*vault_pda, false),
            AccountMeta::new(*guardian, false),
            AccountMeta::new(*pending_pda, false),
        ],
        data,
    }
}

pub fn map_anchor_error_code(code: u32) -> (&'static str, &'static str) {
    match code {
        6000 => (
            "UNAUTHORIZED_OWNER",
            "Only the policy owner can perform this action.",
        ),
        6001 => (
            "UNAUTHORIZED_GUARDIAN",
            "Only the authorized guardian relayer can perform this action.",
        ),
        6002 => ("VAULT_PAUSED", "Vault is currently paused by the owner."),
        6003 => ("INVALID_AMOUNT", "Amount must be greater than zero."),
        6004 => (
            "INVALID_POLICY_LIMITS",
            "Daily limit must be greater than or equal to max per tx.",
        ),
        6005 => (
            "EXCEEDS_PER_TX_LIMIT",
            "Payment exceeds the per-transaction hard limit.",
        ),
        6006 => (
            "EXCEEDS_DAILY_LIMIT",
            "Payment exceeds the 24-hour daily hard limit.",
        ),
        6007 => (
            "INSUFFICIENT_VAULT_BALANCE",
            "Vault does not have enough SOL for this payment.",
        ),
        6008 => (
            "BELOW_RENT_EXEMPT",
            "Remaining vault balance would fall below rent-exempt minimum.",
        ),
        6009 => (
            "INSUFFICIENT_ESCROW_BALANCE",
            "Pending payment escrow has insufficient lamports.",
        ),
        6010 => (
            "INVALID_REASON_CODE",
            "Invalid semantic reason code (expected 1..=4).",
        ),
        6011 => (
            "INVALID_CONFIDENCE",
            "Confidence basis points must be between 0 and 10000.",
        ),
        6012 => (
            "INVALID_RECIPIENT",
            "Recipient does not match the pending payment record.",
        ),
        6013 => ("MATH_OVERFLOW", "Arithmetic overflow occurred."),
        _ => (
            "ONCHAIN_PROGRAM_ERROR",
            "Transaction rejected by on-chain Anchor program.",
        ),
    }
}

pub fn parse_simulation_or_rpc_error(
    err_val: &Value,
    logs: &[String],
    fallback_msg: &str,
) -> (Option<u32>, String, String) {
    if let Some(code) = extract_custom_error_code(err_val, logs, fallback_msg) {
        let (label, text) = map_anchor_error_code(code);
        return (Some(code), label.to_string(), text.to_string());
    }

    let err_str = err_val.to_string();
    let logs_joined = logs.join("\n");
    if err_str.contains("InsufficientFundsForRent")
        || logs_joined.contains("InsufficientFundsForRent")
        || fallback_msg.contains("InsufficientFundsForRent")
    {
        return (
            None,
            "BELOW_RENT_EXEMPT".to_string(),
            "Account or recipient balance would fall below Solana rent-exempt minimum.".to_string(),
        );
    }

    if err_str.contains("InsufficientFunds")
        || logs_joined.contains("insufficient lamports")
        || fallback_msg.contains("insufficient lamports")
    {
        return (
            None,
            "INSUFFICIENT_GUARDIAN_OR_VAULT_FUNDS".to_string(),
            "Insufficient SOL balance for transaction fees or transfer.".to_string(),
        );
    }

    (
        None,
        "ONCHAIN_REJECTED".to_string(),
        format!("Transaction rejected on-chain: {fallback_msg}"),
    )
}

fn extract_custom_error_code(err_val: &Value, logs: &[String], fallback_msg: &str) -> Option<u32> {
    if let Some(arr) = err_val.get("InstructionError").and_then(|v| v.as_array()) {
        for elem in arr {
            if let Some(code) = elem.get("Custom").and_then(|c| c.as_u64()) {
                return u32::try_from(code).ok();
            }
        }
    }

    for line in logs {
        if let Some(idx) = line.find("Error Number:") {
            let after = line[idx + "Error Number:".len()..].trim();
            let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
            if let Ok(code) = digits.parse::<u32>() {
                return Some(code);
            }
        }
        if let Some(code) = extract_hex_custom_error(line) {
            return Some(code);
        }
    }

    extract_hex_custom_error(fallback_msg)
}

fn extract_hex_custom_error(text: &str) -> Option<u32> {
    let marker = "custom program error: 0x";
    let lower = text.to_lowercase();
    let idx = lower.find(marker)?;
    let hex_part = &lower[idx + marker.len()..];
    let hex_digits: String = hex_part.chars().take_while(|c| c.is_ascii_hexdigit()).collect();
    u32::from_str_radix(&hex_digits, 16).ok()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TxOutcome {
    Confirmed {
        signature: String,
    },
    BlockedOnChain {
        error_code: Option<u32>,
        reason_label: String,
        reason_text: String,
    },
}

pub trait ChainGateway: Send + Sync {
    fn program_id(&self) -> Pubkey;

    fn fetch_vault_policy<'a>(
        &'a self,
        policy_pda: &'a Pubkey,
    ) -> Pin<Box<dyn Future<Output = Result<Option<VaultPolicyState>, String>> + Send + 'a>>;

    fn fetch_pending_payment<'a>(
        &'a self,
        pending_pda: &'a Pubkey,
    ) -> Pin<Box<dyn Future<Output = Result<Option<PendingPaymentState>, String>> + Send + 'a>>;

    fn get_balance<'a>(
        &'a self,
        pubkey: &'a Pubkey,
    ) -> Pin<Box<dyn Future<Output = Result<u64, String>> + Send + 'a>>;

    fn simulate_and_send_tx<'a>(
        &'a self,
        ix: Instruction,
        payer: &'a Pubkey,
        signers: &'a [&'a Keypair],
    ) -> Pin<Box<dyn Future<Output = Result<TxOutcome, String>> + Send + 'a>>;
}

#[derive(Clone)]
pub struct SolanaRpcClient {
    client: Client,
    rpc_url: String,
    program_id: Pubkey,
}

#[derive(Deserialize)]
struct JsonRpcResponse {
    result: Option<Value>,
    error: Option<JsonRpcError>,
}

#[derive(Deserialize)]
struct JsonRpcError {
    code: i64,
    message: String,
    data: Option<Value>,
}

enum RpcAttemptError {
    Transient(JsonRpcError),
    Fatal(JsonRpcError),
}

impl SolanaRpcClient {
    pub fn new(rpc_url: String, program_id: Pubkey) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(12))
            .tcp_nodelay(true)
            .build()
            .unwrap_or_else(|_| Client::new());

        Self {
            client,
            rpc_url,
            program_id,
        }
    }

    pub fn program_id(&self) -> Pubkey {
        self.program_id
    }

    pub fn rpc_url(&self) -> &str {
        &self.rpc_url
    }

    async fn rpc_call_once(&self, method: &str, params: Value) -> Result<Value, RpcAttemptError> {
        let payload = json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": method,
            "params": params
        });

        let resp = self
            .client
            .post(&self.rpc_url)
            .json(&payload)
            .send()
            .await
            .map_err(|e| {
                RpcAttemptError::Transient(JsonRpcError {
                    code: -32000,
                    message: format!("HTTP request to Solana RPC failed: {e}"),
                    data: None,
                })
            })?;

        let status = resp.status();
        if matches!(status.as_u16(), 429 | 502 | 503) {
            return Err(RpcAttemptError::Transient(JsonRpcError {
                code: -32001,
                message: format!("Transient Solana RPC HTTP error ({status}) for {method}"),
                data: None,
            }));
        }

        let parsed: JsonRpcResponse = resp.json().await.map_err(|e| {
            let err = JsonRpcError {
                code: -32001,
                message: format!("Invalid JSON-RPC response (HTTP {status}): {e}"),
                data: None,
            };
            if e.is_timeout() || e.is_connect() || e.is_body() {
                RpcAttemptError::Transient(err)
            } else {
                RpcAttemptError::Fatal(err)
            }
        })?;

        if let Some(err) = parsed.error {
            return Err(RpcAttemptError::Fatal(err));
        }

        parsed.result.ok_or_else(|| {
            RpcAttemptError::Fatal(JsonRpcError {
                code: -32002,
                message: format!("Missing result field for {method}"),
                data: None,
            })
        })
    }

    /// Retries transient HTTP/network/429/502/503 failures for safe, read-only RPC methods.
    async fn rpc_call_readonly(&self, method: &str, params: Value) -> Result<Value, JsonRpcError> {
        let mut attempt = 0usize;
        loop {
            match self.rpc_call_once(method, params.clone()).await {
                Ok(val) => return Ok(val),
                Err(RpcAttemptError::Transient(_)) if attempt < READONLY_RPC_MAX_RETRIES => {
                    attempt += 1;
                    tokio::time::sleep(READONLY_RPC_BACKOFF).await;
                }
                Err(RpcAttemptError::Transient(err)) | Err(RpcAttemptError::Fatal(err)) => {
                    return Err(err);
                }
            }
        }
    }

    /// Single-shot JSON-RPC call without retries (required for state-mutating `sendTransaction`).
    async fn rpc_call(&self, method: &str, params: Value) -> Result<Value, JsonRpcError> {
        self.rpc_call_once(method, params).await.map_err(|e| match e {
            RpcAttemptError::Transient(err) | RpcAttemptError::Fatal(err) => err,
        })
    }

    pub async fn fetch_vault_policy(
        &self,
        policy_pda: &Pubkey,
    ) -> Result<Option<VaultPolicyState>, String> {
        let res = self
            .rpc_call_readonly(
                "getAccountInfo",
                json!([
                    policy_pda.to_string(),
                    { "encoding": "base64", "commitment": "confirmed" }
                ]),
            )
            .await
            .map_err(|e| e.message)?;

        let value = match res.get("value") {
            Some(v) if !v.is_null() => v,
            _ => return Ok(None),
        };

        let owner_str = value
            .get("owner")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "missing account owner in getAccountInfo".to_string())?;
        if owner_str != self.program_id.to_string() {
            return Err(format!(
                "VaultPolicy account owner mismatch: expected {}, got {owner_str}",
                self.program_id
            ));
        }

        let b64_data = value
            .get("data")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|v| v.as_str())
            .ok_or_else(|| "missing base64 account data".to_string())?;

        let raw_bytes = STANDARD
            .decode(b64_data)
            .map_err(|e| format!("failed to decode VaultPolicy base64: {e}"))?;

        VaultPolicyState::from_account_data(&raw_bytes).map(Some)
    }

    pub async fn fetch_pending_payment(
        &self,
        pending_pda: &Pubkey,
    ) -> Result<Option<PendingPaymentState>, String> {
        let res = self
            .rpc_call_readonly(
                "getAccountInfo",
                json!([
                    pending_pda.to_string(),
                    { "encoding": "base64", "commitment": "confirmed" }
                ]),
            )
            .await
            .map_err(|e| e.message)?;

        let value = match res.get("value") {
            Some(v) if !v.is_null() => v,
            _ => return Ok(None),
        };

        if value.get("lamports").and_then(|v| v.as_u64()) == Some(0) {
            return Ok(None);
        }

        let owner_str = value
            .get("owner")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "missing account owner in getAccountInfo".to_string())?;
        if owner_str != self.program_id.to_string() {
            return Err(format!(
                "PendingPayment account owner mismatch: expected {}, got {owner_str}",
                self.program_id
            ));
        }

        let b64_data = value
            .get("data")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|v| v.as_str())
            .ok_or_else(|| "missing base64 account data".to_string())?;

        let raw_bytes = STANDARD
            .decode(b64_data)
            .map_err(|e| format!("failed to decode PendingPayment base64: {e}"))?;

        PendingPaymentState::from_account_data(&raw_bytes).map(Some)
    }

    pub async fn get_balance(&self, pubkey: &Pubkey) -> Result<u64, String> {
        let res = self
            .rpc_call_readonly(
                "getBalance",
                json!([pubkey.to_string(), { "commitment": "confirmed" }]),
            )
            .await
            .map_err(|e| e.message)?;

        res.get("value")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "missing balance value in getBalance".to_string())
    }

    pub async fn get_latest_blockhash(&self) -> Result<Hash, String> {
        let res = self
            .rpc_call_readonly(
                "getLatestBlockhash",
                json!([{ "commitment": "confirmed" }]),
            )
            .await
            .map_err(|e| e.message)?;

        let bh_str = res
            .get("value")
            .and_then(|v| v.get("blockhash"))
            .and_then(|v| v.as_str())
            .ok_or_else(|| "missing blockhash in getLatestBlockhash".to_string())?;

        Hash::from_str(bh_str).map_err(|e| format!("invalid blockhash '{bh_str}': {e}"))
    }

    pub async fn simulate_and_send_tx(
        &self,
        ix: Instruction,
        payer: &Pubkey,
        signers: &[&Keypair],
    ) -> Result<TxOutcome, String> {
        let blockhash = self.get_latest_blockhash().await?;
        let tx = Transaction::new_signed_with_payer(&[ix], Some(payer), signers, blockhash);
        let raw_tx =
            bincode::serialize(&tx).map_err(|e| format!("failed to serialize transaction: {e}"))?;
        let tx_b64 = STANDARD.encode(&raw_tx);

        let sim_res = self
            .rpc_call(
                "simulateTransaction",
                json!([
                    tx_b64,
                    {
                        "encoding": "base64",
                        "commitment": "confirmed",
                        "sigVerify": true
                    }
                ]),
            )
            .await
            .map_err(|e| format!("simulateTransaction RPC error ({}): {}", e.code, e.message))?;

        let sim_value = sim_res
            .get("value")
            .ok_or_else(|| "missing value in simulateTransaction".to_string())?;

        let logs: Vec<String> = sim_value
            .get("logs")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| item.as_str().map(ToString::to_string))
                    .collect()
            })
            .unwrap_or_default();

        if let Some(err_val) = sim_value.get("err").filter(|v| !v.is_null()) {
            let (error_code, reason_label, reason_text) =
                parse_simulation_or_rpc_error(err_val, &logs, &err_val.to_string());
            return Ok(TxOutcome::BlockedOnChain {
                error_code,
                reason_label,
                reason_text,
            });
        }

        let sig_val = match self
            .rpc_call(
                "sendTransaction",
                json!([
                    tx_b64,
                    {
                        "encoding": "base64",
                        "skipPreflight": true,
                        "preflightCommitment": "confirmed",
                        "maxRetries": 3
                    }
                ]),
            )
            .await
        {
            Ok(v) => v,
            Err(rpc_err) => {
                if let Some(outcome) = try_map_rpc_err_to_block(&rpc_err) {
                    return Ok(outcome);
                }
                return Err(format!(
                    "sendTransaction RPC error ({}): {}",
                    rpc_err.code, rpc_err.message
                ));
            }
        };

        let signature = sig_val
            .as_str()
            .ok_or_else(|| "expected signature string from sendTransaction".to_string())?
            .to_string();

        for _ in 0..40 {
            let statuses = self
                .rpc_call(
                    "getSignatureStatuses",
                    json!([[signature], { "searchTransactionHistory": false }]),
                )
                .await
                .map_err(|e| e.message)?;

            if let Some(status_obj) = statuses
                .get("value")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.first())
                .filter(|v| !v.is_null())
            {
                if let Some(tx_err) = status_obj.get("err").filter(|v| !v.is_null()) {
                    let (error_code, reason_label, reason_text) =
                        parse_simulation_or_rpc_error(tx_err, &[], &tx_err.to_string());
                    return Ok(TxOutcome::BlockedOnChain {
                        error_code,
                        reason_label,
                        reason_text,
                    });
                }

                let conf_status = status_obj
                    .get("confirmationStatus")
                    .and_then(|v| v.as_str());
                let finalized_fallback = conf_status.is_none()
                    && status_obj
                        .get("confirmations")
                        .map(|c| c.is_null() || c.as_u64().unwrap_or(0) > 0)
                        .unwrap_or(false);

                if matches!(conf_status, Some("confirmed" | "finalized")) || finalized_fallback {
                    return Ok(TxOutcome::Confirmed { signature });
                }
            }

            tokio::time::sleep(Duration::from_millis(250)).await;
        }

        Err(format!(
            "timed out waiting for Devnet confirmation of tx {signature}"
        ))
    }
}

impl ChainGateway for SolanaRpcClient {
    fn program_id(&self) -> Pubkey {
        SolanaRpcClient::program_id(self)
    }

    fn fetch_vault_policy<'a>(
        &'a self,
        policy_pda: &'a Pubkey,
    ) -> Pin<Box<dyn Future<Output = Result<Option<VaultPolicyState>, String>> + Send + 'a>> {
        Box::pin(SolanaRpcClient::fetch_vault_policy(self, policy_pda))
    }

    fn fetch_pending_payment<'a>(
        &'a self,
        pending_pda: &'a Pubkey,
    ) -> Pin<Box<dyn Future<Output = Result<Option<PendingPaymentState>, String>> + Send + 'a>> {
        Box::pin(SolanaRpcClient::fetch_pending_payment(self, pending_pda))
    }

    fn get_balance<'a>(
        &'a self,
        pubkey: &'a Pubkey,
    ) -> Pin<Box<dyn Future<Output = Result<u64, String>> + Send + 'a>> {
        Box::pin(SolanaRpcClient::get_balance(self, pubkey))
    }

    fn simulate_and_send_tx<'a>(
        &'a self,
        ix: Instruction,
        payer: &'a Pubkey,
        signers: &'a [&'a Keypair],
    ) -> Pin<Box<dyn Future<Output = Result<TxOutcome, String>> + Send + 'a>> {
        Box::pin(SolanaRpcClient::simulate_and_send_tx(
            self, ix, payer, signers,
        ))
    }
}

fn try_map_rpc_err_to_block(rpc_err: &JsonRpcError) -> Option<TxOutcome> {
    let data = rpc_err.data.as_ref();
    let err_val = data.and_then(|d| d.get("err")).unwrap_or(&Value::Null);
    let logs: Vec<String> = data
        .and_then(|d| d.get("logs"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.as_str().map(ToString::to_string))
                .collect()
        })
        .unwrap_or_default();

    let combined = format!("{} {} {}", rpc_err.message, err_val, logs.join("\n"));
    let is_onchain_block = !err_val.is_null()
        || combined.contains("InstructionError")
        || combined.contains("custom program error")
        || combined.contains("Error Number:")
        || combined.contains("InsufficientFundsForRent");

    if !is_onchain_block {
        return None;
    }

    let (error_code, reason_label, reason_text) =
        parse_simulation_or_rpc_error(err_val, &logs, &rpc_err.message);
    Some(TxOutcome::BlockedOnChain {
        error_code,
        reason_label,
        reason_text,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn anchor_discriminators_match_spec_sha256_prefixes() {
        assert_eq!(
            anchor_discriminator("global", "execute_payment"),
            [86, 4, 7, 7, 120, 139, 232, 139]
        );
        assert_eq!(
            anchor_discriminator("global", "escrow_payment"),
            [139, 86, 100, 49, 169, 160, 160, 12]
        );
        assert_eq!(
            anchor_discriminator("account", "VaultPolicy"),
            [114, 95, 33, 99, 228, 82, 116, 98]
        );
    }

    #[test]
    fn pda_derivations_match_anchor_seeds() {
        let program_id = Pubkey::from_str(DEFAULT_PROGRAM_ID).unwrap();
        let owner = Pubkey::from_str("5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq").unwrap();

        let (policy_pda, _) = derive_policy_pda(&owner, &program_id);
        let (vault_pda, _) = derive_vault_pda(&owner, &program_id);
        let (pending_0, _) = derive_pending_pda(&policy_pda, 0, &program_id);
        let (pending_1, _) = derive_pending_pda(&policy_pda, 1, &program_id);

        assert_eq!(
            policy_pda.to_string(),
            "HF3h3sv7UHk77dgbRkoJZXwxvQc9Fsp95dDDDEgXFxY2"
        );
        assert_eq!(
            vault_pda.to_string(),
            "DxgzwpHLT1WCTVad4ahBagJ8LXsFzryZaQcmY645kELn"
        );
        assert_eq!(
            pending_0.to_string(),
            "FA5BjXLwH6AmcFQSSuBxejwgxzBtDK1xrwgxaWRbCRcb"
        );
        assert_eq!(
            pending_1.to_string(),
            "8anTe1CP97vKNMt9ZGYvB1YaeVNrR9fJ2BPuTU8eZRJr"
        );
    }

    #[test]
    fn vault_policy_decodes_spec_byte_layout_and_rejects_malformed_accounts() {
        let owner = Pubkey::new_from_array([0x11u8; 32]);
        let guardian = Pubkey::new_from_array([0x22u8; 32]);
        let max_per_tx_lamports = 50_000_000u64;
        let daily_limit_lamports = 150_000_000u64;
        let spent_today_lamports = 10_000_000u64;
        let window_start_ts = 1_764_280_000i64;
        let nonce = 7u64;

        let mut spec_buf = [0u8; 115];
        spec_buf[0..8].copy_from_slice(&[114, 95, 33, 99, 228, 82, 116, 98]);
        spec_buf[8..40].copy_from_slice(owner.as_ref());
        spec_buf[40..72].copy_from_slice(guardian.as_ref());
        spec_buf[72..80].copy_from_slice(&max_per_tx_lamports.to_le_bytes());
        spec_buf[80..88].copy_from_slice(&daily_limit_lamports.to_le_bytes());
        spec_buf[88..96].copy_from_slice(&spent_today_lamports.to_le_bytes());
        spec_buf[96..104].copy_from_slice(&window_start_ts.to_le_bytes());
        spec_buf[104..112].copy_from_slice(&nonce.to_le_bytes());
        spec_buf[112] = 0u8;
        spec_buf[113] = 254u8;
        spec_buf[114] = 253u8;

        let decoded = VaultPolicyState::from_account_data(&spec_buf).unwrap();
        assert_eq!(decoded.owner, owner);
        assert_eq!(decoded.guardian, guardian);
        assert_eq!(decoded.max_per_tx_lamports, max_per_tx_lamports);
        assert_eq!(decoded.daily_limit_lamports, daily_limit_lamports);
        assert_eq!(decoded.spent_today_lamports, spent_today_lamports);
        assert_eq!(decoded.window_start_ts, window_start_ts);
        assert_eq!(decoded.nonce, nonce);
        assert!(!decoded.paused);
        assert_eq!(decoded.policy_bump, 254);
        assert_eq!(decoded.vault_bump, 253);
        assert_eq!(decoded.to_account_data(), spec_buf);

        let mut bad_disc = spec_buf;
        bad_disc[0] ^= 0xff;
        assert!(VaultPolicyState::from_account_data(&bad_disc).is_err());

        assert!(VaultPolicyState::from_account_data(&spec_buf[..114]).is_err());
    }

    #[test]
    fn instruction_layouts_match_spec() {
        let program_id = Pubkey::from_str(DEFAULT_PROGRAM_ID).unwrap();
        let guardian = Pubkey::new_unique();
        let policy = Pubkey::new_unique();
        let vault = Pubkey::new_unique();
        let pending = Pubkey::new_unique();
        let recipient = Pubkey::new_unique();

        let ix_exec = build_execute_payment_ix(
            &program_id,
            &guardian,
            &policy,
            &vault,
            &recipient,
            10_000_000,
        );
        assert_eq!(ix_exec.data.len(), 16);
        assert_eq!(&ix_exec.data[0..8], &[86, 4, 7, 7, 120, 139, 232, 139]);
        assert_eq!(&ix_exec.data[8..16], &10_000_000u64.to_le_bytes());
        assert_eq!(ix_exec.accounts.len(), 5);
        assert!(ix_exec.accounts[0].is_signer);
        assert!(ix_exec.accounts[3].is_writable);
        assert_eq!(ix_exec.accounts[4].pubkey, SYSTEM_PROGRAM_ID);

        let ix_escrow = build_escrow_payment_ix(
            &program_id,
            &guardian,
            &policy,
            &vault,
            &pending,
            &recipient,
            20_000_000,
            1,
            9400,
        );
        assert_eq!(ix_escrow.data.len(), 19);
        assert_eq!(&ix_escrow.data[0..8], &[139, 86, 100, 49, 169, 160, 160, 12]);
        assert_eq!(&ix_escrow.data[8..16], &20_000_000u64.to_le_bytes());
        assert_eq!(ix_escrow.data[16], 1);
        assert_eq!(&ix_escrow.data[17..19], &9400u16.to_le_bytes());
        assert_eq!(ix_escrow.accounts.len(), 6);
        assert!(!ix_escrow.accounts[4].is_writable);
        assert_eq!(ix_escrow.accounts[5].pubkey, SYSTEM_PROGRAM_ID);
    }

    #[test]
    fn pending_payment_decodes_100_byte_layout_and_approve_reject_builders_match_idl() {
        let policy = Pubkey::new_from_array([0x31u8; 32]);
        let recipient = Pubkey::new_from_array([0x42u8; 32]);
        let amount_lamports = 20_000_000u64;
        let nonce = 4u64;
        let reason_code = 1u8;
        let confidence_bps = 9_450u16;
        let created_at = 1_764_290_123i64;
        let bump = 252u8;

        let mut raw = [0u8; 100];
        // Independent SHA-256("account:PendingPayment")[0..8]
        raw[0..8].copy_from_slice(&[150, 214, 92, 78, 38, 231, 206, 14]);
        raw[8..40].copy_from_slice(policy.as_ref());
        raw[40..72].copy_from_slice(recipient.as_ref());
        raw[72..80].copy_from_slice(&amount_lamports.to_le_bytes());
        raw[80..88].copy_from_slice(&nonce.to_le_bytes());
        raw[88] = reason_code;
        raw[89..91].copy_from_slice(&confidence_bps.to_le_bytes());
        raw[91..99].copy_from_slice(&created_at.to_le_bytes());
        raw[99] = bump;

        let decoded = PendingPaymentState::from_account_data(&raw).unwrap();
        assert_eq!(decoded.policy, policy);
        assert_eq!(decoded.recipient, recipient);
        assert_eq!(decoded.amount_lamports, amount_lamports);
        assert_eq!(decoded.nonce, nonce);
        assert_eq!(decoded.reason_code, reason_code);
        assert_eq!(decoded.confidence_bps, confidence_bps);
        assert_eq!(decoded.created_at, created_at);
        assert_eq!(decoded.bump, bump);
        assert_eq!(decoded.to_account_data(), raw);

        let mut wrong_disc = raw;
        wrong_disc[0] ^= 0xff;
        assert!(PendingPaymentState::from_account_data(&wrong_disc).is_err());
        assert!(PendingPaymentState::from_account_data(&raw[..99]).is_err());

        let program_id = Pubkey::from_str(DEFAULT_PROGRAM_ID).unwrap();
        let owner = Pubkey::new_unique();
        let guardian = Pubkey::new_unique();
        let vault = Pubkey::new_unique();
        let pending_pda = Pubkey::new_unique();

        let ix_approve = build_approve_pending_ix(
            &program_id,
            &owner,
            &policy,
            &guardian,
            &pending_pda,
            &recipient,
        );
        // Independent SHA-256("global:approve_pending")[0..8]
        assert_eq!(ix_approve.data, vec![171, 11, 173, 28, 199, 199, 129, 178]);
        assert_eq!(ix_approve.accounts.len(), 5);
        assert_eq!(ix_approve.accounts[0], AccountMeta::new(owner, true));
        assert_eq!(ix_approve.accounts[1], AccountMeta::new_readonly(policy, false));
        assert_eq!(ix_approve.accounts[2], AccountMeta::new(guardian, false));
        assert_eq!(ix_approve.accounts[3], AccountMeta::new(pending_pda, false));
        assert_eq!(ix_approve.accounts[4], AccountMeta::new(recipient, false));

        let ix_reject = build_reject_pending_ix(
            &program_id,
            &owner,
            &policy,
            &vault,
            &guardian,
            &pending_pda,
        );
        // Independent SHA-256("global:reject_pending")[0..8]
        assert_eq!(ix_reject.data, vec![238, 90, 25, 174, 160, 197, 129, 146]);
        assert_eq!(ix_reject.accounts.len(), 5);
        assert_eq!(ix_reject.accounts[0], AccountMeta::new(owner, true));
        assert_eq!(ix_reject.accounts[1], AccountMeta::new(policy, false));
        assert_eq!(ix_reject.accounts[2], AccountMeta::new(vault, false));
        assert_eq!(ix_reject.accounts[3], AccountMeta::new(guardian, false));
        assert_eq!(ix_reject.accounts[4], AccountMeta::new(pending_pda, false));
    }

    #[test]
    fn demo_owner_keypair_loader_supports_none_base58_and_json_array() {
        use solana_sdk::signature::Signer;

        assert!(resolve_optional_demo_owner_keypair(None, None, None)
            .unwrap()
            .is_none());
        assert!(resolve_optional_demo_owner_keypair(Some("   "), Some(""), Some(" "))
            .unwrap()
            .is_none());

        let expected = Keypair::new_from_array([0x55u8; 32]);
        let b58_full = bs58::encode(expected.to_bytes()).into_string();
        let loaded_b58 =
            resolve_optional_demo_owner_keypair(Some(&b58_full), None, None)
                .unwrap()
                .expect("expected Some(Keypair)");
        assert_eq!(loaded_b58.pubkey(), expected.pubkey());

        let json_arr = serde_json::to_string(&expected.to_bytes().to_vec()).unwrap();
        let loaded_json =
            resolve_optional_demo_owner_keypair(None, Some(&json_arr), None)
                .unwrap()
                .expect("expected Some(Keypair)");
        assert_eq!(loaded_json.pubkey(), expected.pubkey());
    }

    #[test]
    fn anchor_error_extraction_handles_json_logs_and_hex() {
        let json_err = json!({ "InstructionError": [0, { "Custom": 6005 }] });
        let (code, label, _) = parse_simulation_or_rpc_error(&json_err, &[], "custom");
        assert_eq!(code, Some(6005));
        assert_eq!(label, "EXCEEDS_PER_TX_LIMIT");

        let logs = vec!["Program log: AnchorError thrown in programs/intentlock/src/lib.rs:250. Error Code: ExceedsDailyLimit. Error Number: 6006.".to_string()];
        let (code, label, _) = parse_simulation_or_rpc_error(&Value::Null, &logs, "failed");
        assert_eq!(code, Some(6006));
        assert_eq!(label, "EXCEEDS_DAILY_LIMIT");

        let (code, label, _) = parse_simulation_or_rpc_error(
            &Value::Null,
            &[],
            "Error processing Instruction 0: custom program error: 0x1777",
        );
        assert_eq!(code, Some(6007));
        assert_eq!(label, "INSUFFICIENT_VAULT_BALANCE");
    }

    #[tokio::test]
    async fn readonly_rpc_retries_transient_http_errors_while_send_transaction_never_retries() {
        use axum::http::StatusCode;
        use axum::response::IntoResponse;
        use axum::routing::post;
        use axum::{Json, Router};
        use solana_sdk::signature::Signer;
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        use tokio::net::TcpListener;

        let balance_attempts = Arc::new(AtomicUsize::new(0));
        let send_attempts = Arc::new(AtomicUsize::new(0));
        let balance_counter = Arc::clone(&balance_attempts);
        let send_counter = Arc::clone(&send_attempts);

        let app = Router::new().route(
            "/",
            post(move |Json(body): Json<Value>| {
                let balance_counter = Arc::clone(&balance_counter);
                let send_counter = Arc::clone(&send_counter);
                async move {
                    let method = body["method"].as_str().unwrap_or("");
                    match method {
                        "getBalance" => {
                            let n = balance_counter.fetch_add(1, Ordering::SeqCst);
                            if n == 0 {
                                return (StatusCode::TOO_MANY_REQUESTS, "rate limited").into_response();
                            }
                            if n == 1 {
                                return (StatusCode::SERVICE_UNAVAILABLE, "upstream hiccup")
                                    .into_response();
                            }
                            Json(json!({
                                "jsonrpc": "2.0",
                                "id": body["id"],
                                "result": { "value": 42_000_000u64 }
                            }))
                            .into_response()
                        }
                        "getLatestBlockhash" => Json(json!({
                            "jsonrpc": "2.0",
                            "id": body["id"],
                            "result": {
                                "value": {
                                    "blockhash": Hash::new_from_array([3u8; 32]).to_string(),
                                    "lastValidBlockHeight": 100
                                }
                            }
                        }))
                        .into_response(),
                        "simulateTransaction" => Json(json!({
                            "jsonrpc": "2.0",
                            "id": body["id"],
                            "result": { "value": { "err": null, "logs": [] } }
                        }))
                        .into_response(),
                        "sendTransaction" => {
                            send_counter.fetch_add(1, Ordering::SeqCst);
                            (StatusCode::SERVICE_UNAVAILABLE, "gateway down").into_response()
                        }
                        _ => Json(json!({ "jsonrpc": "2.0", "id": body["id"], "result": null }))
                            .into_response(),
                    }
                }
            }),
        );

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });

        let program_id = Pubkey::from_str(DEFAULT_PROGRAM_ID).unwrap();
        let client = SolanaRpcClient::new(format!("http://{addr}"), program_id);
        let pubkey = Pubkey::new_unique();

        let balance = client.get_balance(&pubkey).await.unwrap();
        assert_eq!(balance, 42_000_000);
        assert_eq!(balance_attempts.load(Ordering::SeqCst), 3);

        let payer = Keypair::new();
        let ix = build_execute_payment_ix(
            &program_id,
            &payer.pubkey(),
            &Pubkey::new_unique(),
            &Pubkey::new_unique(),
            &Pubkey::new_unique(),
            1_000_000,
        );
        let send_res = client
            .simulate_and_send_tx(ix, &payer.pubkey(), &[&payer])
            .await;
        assert!(send_res.is_err());
        assert_eq!(send_attempts.load(Ordering::SeqCst), 1);
    }
}
