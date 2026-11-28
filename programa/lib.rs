use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

// Deployed Solana Devnet Program ID (Playground replaces this automatically if rebuilt there)
declare_id!("AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT");

const SECONDS_PER_DAY: i64 = 86_400;

#[program]
pub mod intentlock {
    use super::*;

    pub fn initialize_policy(
        ctx: Context<InitializePolicy>,
        max_per_tx_lamports: u64,
        daily_limit_lamports: u64,
        guardian: Pubkey,
    ) -> Result<()> {
        require!(max_per_tx_lamports > 0, IntentLockError::InvalidAmount);
        require!(
            daily_limit_lamports >= max_per_tx_lamports,
            IntentLockError::InvalidPolicyLimits
        );

        let clock = Clock::get()?;
        let policy = &mut ctx.accounts.policy;
        policy.owner = ctx.accounts.owner.key();
        policy.guardian = guardian;
        policy.max_per_tx_lamports = max_per_tx_lamports;
        policy.daily_limit_lamports = daily_limit_lamports;
        policy.spent_today_lamports = 0;
        policy.window_start_ts = clock.unix_timestamp;
        policy.nonce = 0;
        policy.paused = false;
        policy.policy_bump = ctx.bumps.policy;
        policy.vault_bump = ctx.bumps.vault;

        Ok(())
    }

    pub fn deposit(ctx: Context<Deposit>, amount_lamports: u64) -> Result<()> {
        require!(amount_lamports > 0, IntentLockError::InvalidAmount);

        let cpi_ctx = CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            Transfer {
                from: ctx.accounts.owner.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
        );
        system_program::transfer(cpi_ctx, amount_lamports)?;

        Ok(())
    }

    pub fn withdraw(ctx: Context<Withdraw>, amount_lamports: u64) -> Result<()> {
        require!(amount_lamports > 0, IntentLockError::InvalidAmount);

        let vault_balance = ctx.accounts.vault.lamports();
        let remaining = vault_balance
            .checked_sub(amount_lamports)
            .ok_or(IntentLockError::InsufficientVaultBalance)?;
        if remaining > 0 {
            let min_rent = Rent::get()?.minimum_balance(0);
            require!(remaining >= min_rent, IntentLockError::BelowRentExempt);
        }

        let owner_key = ctx.accounts.policy.owner;
        let vault_seeds: &[&[u8]] = &[
            b"vault",
            owner_key.as_ref(),
            &[ctx.accounts.policy.vault_bump],
        ];
        let signer_seeds = &[vault_seeds];

        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.owner.to_account_info(),
            },
            signer_seeds,
        );
        system_program::transfer(cpi_ctx, amount_lamports)?;

        Ok(())
    }

    pub fn set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
        ctx.accounts.policy.paused = paused;
        Ok(())
    }

    pub fn execute_payment(ctx: Context<ExecutePayment>, amount_lamports: u64) -> Result<()> {
        let policy = &mut ctx.accounts.policy;
        enforce_hard_limits(policy, ctx.accounts.vault.lamports(), amount_lamports)?;

        let owner_key = policy.owner;
        let vault_bump = policy.vault_bump;
        let vault_seeds: &[&[u8]] = &[b"vault", owner_key.as_ref(), &[vault_bump]];
        let signer_seeds = &[vault_seeds];

        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.recipient.to_account_info(),
            },
            signer_seeds,
        );
        system_program::transfer(cpi_ctx, amount_lamports)?;

        policy.spent_today_lamports = policy
            .spent_today_lamports
            .checked_add(amount_lamports)
            .ok_or(IntentLockError::MathOverflow)?;
        policy.nonce = policy
            .nonce
            .checked_add(1)
            .ok_or(IntentLockError::MathOverflow)?;

        Ok(())
    }

    pub fn escrow_payment(
        ctx: Context<EscrowPayment>,
        amount_lamports: u64,
        reason_code: u8,
        confidence_bps: u16,
    ) -> Result<()> {
        require!(
            reason_code >= 1 && reason_code <= 4,
            IntentLockError::InvalidReasonCode
        );
        require!(confidence_bps <= 10_000, IntentLockError::InvalidConfidence);

        let policy = &mut ctx.accounts.policy;
        enforce_hard_limits(policy, ctx.accounts.vault.lamports(), amount_lamports)?;

        let clock = Clock::get()?;
        let current_nonce = policy.nonce;
        let owner_key = policy.owner;
        let vault_bump = policy.vault_bump;
        let policy_key = policy.key();

        let pending = &mut ctx.accounts.pending_payment;
        pending.policy = policy_key;
        pending.recipient = ctx.accounts.recipient.key();
        pending.amount_lamports = amount_lamports;
        pending.nonce = current_nonce;
        pending.reason_code = reason_code;
        pending.confidence_bps = confidence_bps;
        pending.created_at = clock.unix_timestamp;
        pending.bump = ctx.bumps.pending_payment;

        let vault_seeds: &[&[u8]] = &[b"vault", owner_key.as_ref(), &[vault_bump]];
        let signer_seeds = &[vault_seeds];

        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.pending_payment.to_account_info(),
            },
            signer_seeds,
        );
        system_program::transfer(cpi_ctx, amount_lamports)?;

        policy.spent_today_lamports = policy
            .spent_today_lamports
            .checked_add(amount_lamports)
            .ok_or(IntentLockError::MathOverflow)?;
        policy.nonce = current_nonce
            .checked_add(1)
            .ok_or(IntentLockError::MathOverflow)?;

        Ok(())
    }

    pub fn approve_pending(ctx: Context<ApprovePending>) -> Result<()> {
        let amount = ctx.accounts.pending_payment.amount_lamports;
        let pending_info = ctx.accounts.pending_payment.to_account_info();
        let recipient_info = ctx.accounts.recipient.to_account_info();

        let updated_pending = pending_info
            .lamports()
            .checked_sub(amount)
            .ok_or(IntentLockError::InsufficientEscrowBalance)?;
        let updated_recipient = recipient_info
            .lamports()
            .checked_add(amount)
            .ok_or(IntentLockError::MathOverflow)?;

        **pending_info.try_borrow_mut_lamports()? = updated_pending;
        **recipient_info.try_borrow_mut_lamports()? = updated_recipient;

        Ok(())
    }

    pub fn reject_pending(ctx: Context<RejectPending>) -> Result<()> {
        let amount = ctx.accounts.pending_payment.amount_lamports;
        let created_at = ctx.accounts.pending_payment.created_at;
        let pending_info = ctx.accounts.pending_payment.to_account_info();
        let vault_info = ctx.accounts.vault.to_account_info();

        let updated_pending = pending_info
            .lamports()
            .checked_sub(amount)
            .ok_or(IntentLockError::InsufficientEscrowBalance)?;
        let updated_vault = vault_info
            .lamports()
            .checked_add(amount)
            .ok_or(IntentLockError::MathOverflow)?;

        **pending_info.try_borrow_mut_lamports()? = updated_pending;
        **vault_info.try_borrow_mut_lamports()? = updated_vault;

        let policy = &mut ctx.accounts.policy;
        if created_at >= policy.window_start_ts {
            policy.spent_today_lamports = policy.spent_today_lamports.saturating_sub(amount);
        }

        Ok(())
    }
}

fn enforce_hard_limits(
    policy: &mut Account<VaultPolicy>,
    vault_balance: u64,
    amount_lamports: u64,
) -> Result<()> {
    require!(!policy.paused, IntentLockError::VaultPaused);
    require!(amount_lamports > 0, IntentLockError::InvalidAmount);
    require!(
        amount_lamports <= policy.max_per_tx_lamports,
        IntentLockError::ExceedsPerTxLimit
    );

    let now = Clock::get()?.unix_timestamp;
    if now.saturating_sub(policy.window_start_ts) >= SECONDS_PER_DAY {
        policy.spent_today_lamports = 0;
        policy.window_start_ts = now;
    }

    let projected_daily = policy
        .spent_today_lamports
        .checked_add(amount_lamports)
        .ok_or(IntentLockError::MathOverflow)?;
    require!(
        projected_daily <= policy.daily_limit_lamports,
        IntentLockError::ExceedsDailyLimit
    );

    let remaining = vault_balance
        .checked_sub(amount_lamports)
        .ok_or(IntentLockError::InsufficientVaultBalance)?;
    if remaining > 0 {
        let min_rent = Rent::get()?.minimum_balance(0);
        require!(remaining >= min_rent, IntentLockError::BelowRentExempt);
    }

    Ok(())
}

#[account]
pub struct VaultPolicy {
    pub owner: Pubkey,             // 32
    pub guardian: Pubkey,          // 32
    pub max_per_tx_lamports: u64,  // 8
    pub daily_limit_lamports: u64, // 8
    pub spent_today_lamports: u64, // 8
    pub window_start_ts: i64,      // 8
    pub nonce: u64,                // 8
    pub paused: bool,              // 1
    pub policy_bump: u8,           // 1
    pub vault_bump: u8,            // 1
}

impl VaultPolicy {
    pub const SPACE: usize = 8 + 32 + 32 + 8 + 8 + 8 + 8 + 8 + 1 + 1 + 1; // 115 bytes
}

#[account]
pub struct PendingPayment {
    pub policy: Pubkey,       // 32
    pub recipient: Pubkey,    // 32
    pub amount_lamports: u64, // 8
    pub nonce: u64,           // 8
    pub reason_code: u8,      // 1 (1=PROMPT_INJECTION, 2=RECIPIENT_MISMATCH, 3=TASK_INTENT_DRIFT, 4=SUSPICIOUS_AMOUNT)
    pub confidence_bps: u16,  // 2 (0..=10000)
    pub created_at: i64,      // 8
    pub bump: u8,             // 1
}

impl PendingPayment {
    pub const SPACE: usize = 8 + 32 + 32 + 8 + 8 + 1 + 2 + 8 + 1; // 100 bytes
}

#[derive(Accounts)]
pub struct InitializePolicy<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        init,
        payer = owner,
        space = VaultPolicy::SPACE,
        seeds = [b"policy", owner.key().as_ref()],
        bump
    )]
    pub policy: Account<'info, VaultPolicy>,
    #[account(
        seeds = [b"vault", owner.key().as_ref()],
        bump
    )]
    pub vault: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        seeds = [b"policy", owner.key().as_ref()],
        bump = policy.policy_bump,
        has_one = owner @ IntentLockError::UnauthorizedOwner
    )]
    pub policy: Account<'info, VaultPolicy>,
    #[account(
        mut,
        seeds = [b"vault", owner.key().as_ref()],
        bump = policy.vault_bump
    )]
    pub vault: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        seeds = [b"policy", owner.key().as_ref()],
        bump = policy.policy_bump,
        has_one = owner @ IntentLockError::UnauthorizedOwner
    )]
    pub policy: Account<'info, VaultPolicy>,
    #[account(
        mut,
        seeds = [b"vault", owner.key().as_ref()],
        bump = policy.vault_bump
    )]
    pub vault: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetPaused<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"policy", owner.key().as_ref()],
        bump = policy.policy_bump,
        has_one = owner @ IntentLockError::UnauthorizedOwner
    )]
    pub policy: Account<'info, VaultPolicy>,
}

#[derive(Accounts)]
pub struct ExecutePayment<'info> {
    #[account(mut)]
    pub guardian: Signer<'info>,
    #[account(
        mut,
        seeds = [b"policy", policy.owner.as_ref()],
        bump = policy.policy_bump,
        has_one = guardian @ IntentLockError::UnauthorizedGuardian
    )]
    pub policy: Account<'info, VaultPolicy>,
    #[account(
        mut,
        seeds = [b"vault", policy.owner.as_ref()],
        bump = policy.vault_bump
    )]
    pub vault: SystemAccount<'info>,
    /// CHECK: Any valid Solana account can receive SOL
    #[account(mut)]
    pub recipient: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct EscrowPayment<'info> {
    #[account(mut)]
    pub guardian: Signer<'info>,
    #[account(
        mut,
        seeds = [b"policy", policy.owner.as_ref()],
        bump = policy.policy_bump,
        has_one = guardian @ IntentLockError::UnauthorizedGuardian
    )]
    pub policy: Account<'info, VaultPolicy>,
    #[account(
        mut,
        seeds = [b"vault", policy.owner.as_ref()],
        bump = policy.vault_bump
    )]
    pub vault: SystemAccount<'info>,
    #[account(
        init,
        payer = guardian,
        space = PendingPayment::SPACE,
        seeds = [b"pending", policy.key().as_ref(), &policy.nonce.to_le_bytes()],
        bump
    )]
    pub pending_payment: Account<'info, PendingPayment>,
    /// CHECK: Stored as intended recipient on PendingPayment
    pub recipient: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ApprovePending<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        seeds = [b"policy", owner.key().as_ref()],
        bump = policy.policy_bump,
        has_one = owner @ IntentLockError::UnauthorizedOwner
    )]
    pub policy: Account<'info, VaultPolicy>,
    /// CHECK: Verified against policy.guardian to refund escrow rent
    #[account(mut, address = policy.guardian @ IntentLockError::UnauthorizedGuardian)]
    pub guardian: UncheckedAccount<'info>,
    #[account(
        mut,
        close = guardian,
        seeds = [b"pending", policy.key().as_ref(), &pending_payment.nonce.to_le_bytes()],
        bump = pending_payment.bump,
        has_one = policy
    )]
    pub pending_payment: Account<'info, PendingPayment>,
    /// CHECK: Verified against pending_payment.recipient
    #[account(mut, address = pending_payment.recipient @ IntentLockError::InvalidRecipient)]
    pub recipient: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct RejectPending<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"policy", owner.key().as_ref()],
        bump = policy.policy_bump,
        has_one = owner @ IntentLockError::UnauthorizedOwner
    )]
    pub policy: Account<'info, VaultPolicy>,
    #[account(
        mut,
        seeds = [b"vault", owner.key().as_ref()],
        bump = policy.vault_bump
    )]
    pub vault: SystemAccount<'info>,
    /// CHECK: Verified against policy.guardian to refund escrow rent
    #[account(mut, address = policy.guardian @ IntentLockError::UnauthorizedGuardian)]
    pub guardian: UncheckedAccount<'info>,
    #[account(
        mut,
        close = guardian,
        seeds = [b"pending", policy.key().as_ref(), &pending_payment.nonce.to_le_bytes()],
        bump = pending_payment.bump,
        has_one = policy
    )]
    pub pending_payment: Account<'info, PendingPayment>,
}

#[error_code]
pub enum IntentLockError {
    #[msg("Only the policy owner can perform this action.")]
    UnauthorizedOwner,
    #[msg("Only the authorized guardian relayer can perform this action.")]
    UnauthorizedGuardian,
    #[msg("Vault is currently paused by the owner.")]
    VaultPaused,
    #[msg("Amount must be greater than zero.")]
    InvalidAmount,
    #[msg("Daily limit must be greater than or equal to max per tx.")]
    InvalidPolicyLimits,
    #[msg("Payment exceeds the per-transaction hard limit.")]
    ExceedsPerTxLimit,
    #[msg("Payment exceeds the 24-hour daily hard limit.")]
    ExceedsDailyLimit,
    #[msg("Vault does not have enough SOL for this payment.")]
    InsufficientVaultBalance,
    #[msg("Remaining vault balance would fall below rent-exempt minimum.")]
    BelowRentExempt,
    #[msg("Pending payment escrow has insufficient lamports.")]
    InsufficientEscrowBalance,
    #[msg("Invalid semantic reason code (expected 1..=4).")]
    InvalidReasonCode,
    #[msg("Confidence basis points must be between 0 and 10000.")]
    InvalidConfidence,
    #[msg("Recipient does not match the pending payment record.")]
    InvalidRecipient,
    #[msg("Arithmetic overflow occurred.")]
    MathOverflow,
}
