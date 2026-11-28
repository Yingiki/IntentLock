# AGENTS.md — IntentLock Team Repository Guide

Welcome! This repository is structured for **3 teammates developing in parallel on 3 isolated branches/folders** with **zero Git merge conflicts**, following **Paso 5 del Método Hackathon ChileDAO** (`docs/05-construir-y-entregar.md`).

## 1. Deployed On-Chain Anchor Program (FROZEN — Already Done!)
- **Program ID (Solana Devnet):** `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT` (details in `ProgramID.md`)
- **Anchor Source:** `programs/intentlock/src/lib.rs` (mirrored at `programa/lib.rs`)
- **Frozen IDL (Anchor 0.29 format):** `idl.json` (mirrored at `programa/idl.json` and `idl/intentlock.json`)
- **Rule:** Do **NOT** modify or redeploy `lib.rs` or `idl.json` from feature branches unless all 3 teammates explicitly agree.

## 2. Choose Your Branch & Folder (Strict Isolation Rule)
Each teammate works **exclusively** inside their assigned folder on their own Git branch:

| Teammate | Git Branch | Assigned Folder | Branch Playbook & AI Prompt | Scoped Spec | Agent Rules |
| --- | --- | --- | --- | --- | --- |
| **1 — Relayer Guardian** | `feat/relayer` | `relayer/` | `relayer/branch_relayer.md` | `relayer/spec.md` | `relayer/AGENTS.md` |
| **2 — AI Agent & x402** | `feat/agent` | `agent/` | `agent/branch_agent.md` | `agent/spec.md` | `agent/AGENTS.md` |
| **3 — Web Console (UI)** | `feat/web` | `web/` | `web/branch_web.md` | `web/spec.md` | `web/AGENTS.md` |

**Golden Rule for AI Coding Agents:**
When working on `feat/<name>`, **NEVER** create, edit, or delete files outside `<name>/`. All shared contracts (`Program ID`, PDA seeds, HTTP JSON schemas, x402 headers, and ports `8080` / `8081` / `5173`) are frozen inside each folder's `spec.md`.

## 3. Security Rules (Mandatory for Public Repo Eligibility)
- The GitHub repository **must stay PUBLIC** for Dev3pack judging.
- **NEVER** commit `*keypair*.json`, `guardian*.json`, wallet seed phrases, or `.env` files with API keys (`OPENROUTER_API_KEY`, etc.). Only commit `.env.example` templates.
