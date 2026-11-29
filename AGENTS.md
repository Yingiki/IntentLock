# AGENTS.md — IntentLock Repository Guide

IntentLock is organized into **4 cleanly decoupled modules** sharing a frozen Solana Devnet Anchor program and wire contracts:

| Module | Directory | Stack & Responsibility | Scoped Rules & Spec |
| --- | --- | --- | --- |
| **On-Chain Program** | `programs/intentlock/` (`programa/`) | Frozen Anchor program (`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`) & IDL (`idl.json`) | `ProgramID.md`, `docs/spec.md` |
| **1 — Relayer Guardian** | `relayer/` | Rust (`axum` + `tokio` + `reqwest` + `solana-sdk`) + `BisonSemanticEvaluator` on port `8080` | `relayer/AGENTS.md`, `relayer/spec.md` |
| **2 — AI Agent & x402** | `agent/` | Zero-key TypeScript + Hono agent runner & x402 v2 demo merchants on port `8081` | `agent/AGENTS.md`, `agent/spec.md` |
| **3 — Web Console (UI)** | `web/` | Vite + React 19 + TypeScript + `@coral-xyz/anchor` `0.29.0` console on port `5173` | `web/AGENTS.md`, `web/spec.md` |

## 1. Deployed On-Chain Anchor Program (FROZEN)
- **Program ID (Solana Devnet):** `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT` (published on-chain IDL at `HDBywTrkQwCDkkNBfKXBzf75Xdx8XZFEceQCoRSScHSs`; details in `ProgramID.md`)
- **Anchor Source:** `programs/intentlock/src/lib.rs` (mirrored at `programa/lib.rs`)
- **Frozen IDL (Anchor 0.29 format):** `idl.json` (mirrored at `programa/idl.json` and `idl/intentlock.json`, bundled in `web/src/idl.json`)
- **Rule:** Do **NOT** modify or redeploy `lib.rs` or `idl.json` unless all teammates explicitly agree.

## 2. Branch Isolation Rule
When working on an isolated feature branch `feat/<name>`, **NEVER** create, edit, or delete files outside `<name>/`. All shared contracts (`Program ID`, PDA seeds, HTTP JSON schemas, x402 headers, and ports `8080` / `8081` / `5173`) are documented inside each folder's `spec.md`.

## 3. Security Rules (Mandatory for Public Repo Eligibility)
- The GitHub repository **must stay PUBLIC** for Dev3pack judging.
- **NEVER** commit `*keypair*.json`, `guardian*.json`, `intentlock-*.json`, wallet seed phrases, or `.env` files with API keys (`OPENROUTER_API_KEY`, etc.). Only commit `.env.example` templates.
