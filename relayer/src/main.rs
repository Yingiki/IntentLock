use intentlock_relayer::api::{build_router, AppState};
use intentlock_relayer::evaluator::BisonSemanticEvaluator;
use intentlock_relayer::solana::{
    load_guardian_keypair, load_optional_demo_owner_keypair, SolanaRpcClient, DEFAULT_PROGRAM_ID,
    DEFAULT_RPC_URL,
};
use solana_sdk::pubkey::Pubkey;
use solana_sdk::signature::Signer;
use std::path::Path;
use std::str::FromStr;
use std::sync::Arc;
use tokio::net::TcpListener;

fn load_env_files() {
    let _ = dotenvy::dotenv();
    if Path::new("relayer/.env").exists() {
        let _ = dotenvy::from_filename("relayer/.env");
    }
}

#[tokio::main]
async fn main() {
    load_env_files();

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(8080);
    let rpc_url =
        std::env::var("SOLANA_RPC_URL").unwrap_or_else(|_| DEFAULT_RPC_URL.to_string());
    let program_id_str =
        std::env::var("PROGRAM_ID").unwrap_or_else(|_| DEFAULT_PROGRAM_ID.to_string());
    let program_id = Pubkey::from_str(program_id_str.trim())
        .unwrap_or_else(|e| panic!("Invalid PROGRAM_ID '{program_id_str}': {e}"));

    let guardian = load_guardian_keypair()
        .unwrap_or_else(|e| panic!("Failed to load Guardian keypair: {e}"));
    let guardian_pubkey = guardian.pubkey();
    let demo_owner_opt = load_optional_demo_owner_keypair()
        .unwrap_or_else(|e| panic!("Failed to load Demo Owner keypair: {e}"));

    let model = std::env::var("EVALUATOR_MODEL").unwrap_or_else(|_| "baseten/bison-1".to_string());
    let evaluator = Arc::new(BisonSemanticEvaluator::new(
        std::env::var("OPENROUTER_API_KEY").ok(),
        model.clone(),
    ));

    let rpc = SolanaRpcClient::new(rpc_url.clone(), program_id);
    let mut app_state = AppState::new(
        rpc,
        guardian,
        evaluator,
        model.clone(),
        std::env::var("RELAYER_API_KEY").ok(),
    );
    if let Some(demo_owner) = demo_owner_opt {
        app_state = app_state.with_demo_owner(demo_owner);
    }
    let demo_owner_pubkey = app_state.demo_owner.pubkey();
    let state = Arc::new(app_state);

    let addr = format!("0.0.0.0:{port}");
    let listener = TcpListener::bind(&addr)
        .await
        .unwrap_or_else(|e| panic!("Failed to bind {addr}: {e}"));

    println!("IntentLock Relayer Guardian listening on http://{addr}");
    println!("  Program ID:      {program_id}");
    println!("  Guardian Pubkey: {guardian_pubkey}");
    println!("  Demo Owner:      {demo_owner_pubkey}");
    println!("  Solana RPC:      {rpc_url}");
    println!("  Evaluator Model: {model}");

    axum::serve(listener, build_router(state))
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("Axum server exited with error");
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    println!("Shutdown signal received, stopping IntentLock Relayer...");
}
