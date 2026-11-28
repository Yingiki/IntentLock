# IntentLock — Deployed Solana Program Context

- **Program ID (Solana Devnet):** `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
- **Cluster / RPC:** Solana Devnet (`https://api.devnet.solana.com`)
- **CAIP-2 Network ID (x402 v2):** `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`
- **Solana Explorer (Program Account):** https://explorer.solana.com/address/AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT?cluster=devnet
- **Anchor Program Source:** `programs/intentlock/src/lib.rs` (mirrored at `programa/lib.rs`)
- **Frozen Anchor IDL (0.29 legacy format):** `idl.json` (mirrored at `programa/idl.json`)

## Frozen PDA Seeds & Sizes

| Account | Seeds | Space | Owner / Notes |
| --- | --- | --- | --- |
| `VaultPolicy` | `["policy", owner_pubkey]` | `115` bytes (`8` disc + `107` data) | Program-owned account storing `owner`, `guardian`, `max_per_tx_lamports`, `daily_limit_lamports`, `spent_today_lamports`, `window_start_ts`, `nonce`, `paused`, `policy_bump`, `vault_bump` |
| `vault` | `["vault", owner_pubkey]` | `0` bytes | System-owned PDA holding native Devnet SOL |
| `PendingPayment` | `["pending", policy_pda, nonce_u64_le_8_bytes]` | `100` bytes (`8` disc + `92` data) | Program-owned escrow PDA holding `amount_lamports` + rent; closed to `guardian` on `approve_pending` or `reject_pending` |

## Security Note

Never commit `program-keypair.json`, `guardian*.json`, wallet seed phrases, or `.env` files containing API keys to this repository. Only public addresses belong in tracked files.
