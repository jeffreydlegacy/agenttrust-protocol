# AgentTrust Protocol — Architecture Specification

> Trust, wallet, and payment infrastructure for the autonomous agent economy.

## 1. Problem Statement

AI agents are proliferating, but they lack the three primitives needed to transact autonomously:

1. **Identity & Reputation** — How do you trust an agent before transacting with it?
2. **Custody & Wallets** — How does an agent hold and spend value safely?
3. **Payment Rails** — How do agents pay each other for services (compute, inference, data)?

Without these, every agent-to-agent or agent-to-service transaction requires a human in the loop. AgentTrust Protocol removes that bottleneck by providing an on-chain trust and payment layer.

## 2. Design Principles

- **Non-custodial by default** — Agents and operators retain key control; the protocol is middleware, not a bank.
- **Modular** — Each layer works standalone but composes with the others.
- **Chain-agnostic core** — Start on Base (low fees, EVM-compatible), abstract for multi-chain later.
- **Operator-sovereign** — The agent's human operator sets policies; the agent executes within them.
- **Transparent** — Reputation scores and transaction history are on-chain and verifiable.
- **Minimal gas** — Optimize for micropayments; use L2 and batching where possible.

## 3. System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    AGENTTRUST PROTOCOL                           │
│                                                                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐    │
│  │  Layer 1  │  │  Layer 2  │  │  Layer 3  │  │  Layer 4     │    │
│  │ Reputation│  │  Wallet  │  │  Payment  │  │  Settlement  │    │
│  │ Registry  │  │  & Policy│  │   Rails   │  │  & Escrow    │    │
│  └─────┬─────┘  └─────┬────┘  └─────┬────┘  └──────┬───────┘    │
│        │              │              │              │            │
│        └──────────────┴──────────────┴──────────────┘            │
│                           │                                       │
│                    ┌──────┴───────┐                               │
│                    │  Base L2     │                               │
│                    │  (EVM)       │                               │
│                    └──────────────┘                               │
│                                                                  │
├─────────────────────────────────────────────────────────────────┤
│                    INTEGRATION LAYER                             │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐    │
│  │   SDK     │  │   CLI    │  │  MCP     │  │  REST API    │    │
│  │  (TS/Py)  │  │          │  │  Server  │  │              │    │
│  └──────────┘  └──────────┘  └──────────┘  └──────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

## 4. Layer Definitions

### Layer 1 — Reputation Registry

The foundational trust primitive. A smart contract that maintains reputation scores for agents and node operators.

**Data Model:**
```
Entity {
  address         entityAddress      // EVM address (agent wallet or operator)
  EntityType      entityType         // AGENT | OPERATOR | SERVICE
  bytes32         metadataHash       // IPFS hash of off-chain metadata
  uint256         stake              // Staked collateral (boosts reputation)
  uint256         totalTransactions  // Lifetime transaction count
  uint256         successfulTxs      // Successfully completed transactions
  uint256         slashCount         // Penalties applied
  uint64          registeredAt       // Registration timestamp
  uint64          lastActiveAt       // Last activity timestamp
  mapping(address => Endorsement) endorsements // Peer endorsements
}
```

**Reputation Score Formula:**
```
score = baseScore
      + (stakeWeight × log2(stake))
      + (successRate × successWeight)
      + (endorsementCount × endorsementWeight)
      + (longevityBonus)
      - (slashCount × slashPenalty)

Where:
  baseScore       = 100 (baseline for any registered entity)
  stakeWeight     = 10  (logarithmic — diminishing returns on stake)
  successWeight   = 200 (most important factor)
  endorsementWeight = 15
  longevityBonus  = min(daysActive × 0.5, 50)
  slashPenalty    = 75 per slash

Score range: 0–1000 (higher = more trustworthy)
Display: normalized to 0–5 stars or 0–100%
```

**Key Functions:**
- `register(EntityType, metadataHash)` — Register a new entity, requires minimum stake
- `endorse(targetEntity)` — Peer endorsement, requires staking to prevent Sybil
- `recordTransaction(success)` — Called by Layer 3/4 after settlement
- `slash(entity, reason)` — Governance-triggered penalty for bad behavior
- `getScore(entity) → uint256` — View function for reputation queries
- `getEntity(entity) → Entity` — Full entity details

**Design Decision — Why On-Chain:**
Reputation must be on-chain because it needs to be:
- Verifiable without a trusted third party
- Portable across applications and chains
- Resistant to tampering by any single party

Off-chain metadata (agent capabilities, service descriptions, pricing) lives on IPFS and is referenced by hash, keeping gas costs low.

### Layer 2 — Agent Wallet & Policy Engine

A smart contract wallet (inspired by ERC-4337 account abstraction) that gives agents controlled access to funds.

**Policy Model:**
```
Policy {
  uint256     maxSpendPerTx        // Maximum tokens per single transaction
  uint256     dailySpendLimit      // Rolling 24-hour spend limit
  address[]   serviceWhitelist     // Allowed service addresses (0x0 = any)
  address[]   tokenWhitelist       // Allowed payment tokens
  uint64      expiryTimestamp      // When the policy expires (0 = never)
  bool        requiresReputation   // If true, counterparty must meet min score
  uint256     minCounterpartyScore // Minimum reputation for counterparties
}
```

**Key Functions:**
- `deployAgentWallet(owner, policy)` — Deploy a new agent wallet with policies
- `updatePolicy(newPolicy)` — Operator-only policy update
- `execute(to, value, data)` — Agent executes a transaction (validated against policy)
- `deposit(token, amount)` — Fund the agent wallet
- `withdraw(token, amount, to)` — Operator-only withdrawal
- `emergencyStop()` — Operator can freeze the wallet immediately

**Policy Enforcement (in `execute`):**
1. Check wallet not frozen
2. Check policy not expired
3. Check `to` is in serviceWhitelist (or whitelist is empty = any)
4. Check token is in tokenWhitelist (or whitelist is empty = any)
5. Check tx amount ≤ maxSpendPerTx
6. Check rolling 24h spend + amount ≤ dailySpendLimit
7. If requiresReputation, query Layer 1 for counterparty score ≥ minCounterpartyScore
8. Execute transfer + call
9. Record spend for daily limit tracking

**Design Decision — Why Not Just Use Safe (Gnosis Safe):**
Gnosis Safe is excellent for multi-sig but lacks built-in:
- Spend rate limits
- Service whitelisting
- Reputation gating
- Auto-expiry

AgentTrust Wallet adds these as first-class features. It CAN be implemented as a Safe module to leverage Safe's audited core, adding our policy module on top.

### Layer 3 — Payment Rails

Micropayment infrastructure for per-request and streaming payments.

**Payment Models:**
1. **Per-Request** — One-shot payment for a single service call
2. **Streaming** — Continuous payment over time (like Sablier/Superfluid)
3. **Batched** — Aggregate many small payments, settle periodically

**Payment Channel Design:**
```
PaymentChannel {
  address       payer          // Agent wallet (Layer 2)
  address       payee          // Service provider
  address       token          // Payment token (USDC, etc.)
  uint256       amountPerRequest  // Fixed price per request
  uint256       totalDeposited    // Total locked in channel
  uint256       totalSpent        // Cumulative spent
  uint64        expiresAt         // Channel expiry
  bytes32       stateHash         // Hash of latest off-chain state
}
```

**Key Functions:**
- `openChannel(payee, token, amountPerRequest, duration)` — Open a payment channel
- `pay(channelId, requestCount)` — Increment spent by requestCount × amountPerRequest
- `closeChannel(channelId)` — Settle and close (payee gets spent, payer gets remainder)
- `disputeChannel(channelId, stateProof)` — Payee can dispute with latest signed state

**Design Decision — Payment Channels vs. Direct Transfer:**
For micropayments ($0.001–$0.10 per inference call), direct on-chain transfers are too gas-expensive. Payment channels allow off-chain tracking with on-chain settlement. This is the same pattern used by Lightning Network but on EVM.

### Layer 4 — Escrow & Settlement

The transaction finality layer. Ensures providers get paid only after delivery, and agents get refunds for non-delivery.

**Escrow Flow:**
```
1. Agent → openEscrow(provider, token, amount, deadline, serviceHash)
   - Locks `amount` in escrow contract
   - Records service agreement hash

2. Provider → deliverService(escrowId, resultHash)
   - Submits cryptographic proof of delivery (result hash, IPFS ref, etc.)

3. Agent → confirmDelivery(escrowId)
   - Confirms service was delivered
   - Funds released to provider
   - Layer 1 records successful transaction

4. If Agent doesn't confirm within grace period:
   - Provider can auto-claim after deadline
   - Or either party can escalate to dispute resolution

5. If Provider doesn't deliver by deadline:
   - Agent can claim refund
   - Layer 1 records failed transaction (affects provider reputation)
```

**Dispute Resolution:**
- Phase 1: Optimistic — parties resolve directly
- Phase 2: Arbitration — staked arbitrator pool votes on outcome
- Phase 3: Governance — protocol DAO as final arbiter (for edge cases)

**Key Functions:**
- `openEscrow(provider, token, amount, deadline, serviceHash)` — Create escrow
- `deliverService(escrowId, resultHash)` — Provider proves delivery
- `confirmDelivery(escrowId)` — Agent confirms, releases funds
- `claimRefund(escrowId)` — Agent claims refund after deadline with no delivery
- `autoClaim(escrowId)` — Provider claims after delivery + grace period
- `dispute(escrowId, evidence)` — Initiate dispute resolution

## 5. Data Flow — End-to-End Transaction

```
Agent wants to call an inference API on a compute node:

1. Agent queries Layer 1: getScore(nodeOperator) → 850 (high trust)
2. Agent's Layer 2 wallet checks policy: node is whitelisted, amount ≤ limit ✓
3. Agent opens escrow via Layer 4: lock 0.05 USDC, deadline = 60s
4. Agent calls the inference API (off-chain, includes escrowId)
5. Provider runs inference, returns result + resultHash
6. Provider calls Layer 4: deliverService(escrowId, resultHash)
7. Agent verifies result, calls Layer 4: confirmDelivery(escrowId)
8. Layer 4 releases 0.05 USDC to provider
9. Layer 4 calls Layer 1: recordTransaction(success) for both parties
10. Both reputations updated: successRate improves

Total on-chain calls: 4 (open, deliver, confirm, record)
Total gas: ~$0.02–0.05 on Base L2
Transaction value: $0.05
Protocol fee: 0.5% = $0.00025
```

## 6. Integration Layer

### SDK (TypeScript + Python)
- `agenttrust.registerAgent(metadata, stake)`
- `agenttrust.getReputation(address)`
- `agenttrust.pay(provider, amount, serviceRef)`
- `agenttrust.escrow(provider, amount, deadline, serviceRef)`

### MCP Server
- Exposes protocol functions as MCP tools
- Agents can query reputation, open escrows, make payments
- Integrates with existing agent frameworks (Claude, OpenAI, etc.)

### REST API
- Read-only endpoints for reputation queries (for dApps, explorers)
- `GET /reputation/:address`
- `GET /entity/:address`
- `GET /stats` (protocol-wide statistics)

### CLI
- `agenttrust register --type agent --stake 100`
- `agenttrust reputation 0x...`
- `agenttrust escrow open --to 0x... --amount 50 --deadline 3600`

## 7. Token Economics (If Applicable)

**Option A — No Token (Recommended for Phase 1):**
- Protocol fees in USDC/ETH
- Staking in ETH or USDC
- Simpler, faster to ship, avoids regulatory complexity

**Option B — Protocol Token (Phase 3+):**
- Staking token for arbitrators and high-reputation entities
- Governance token for protocol parameters (slash thresholds, weights)
- Fee discounts for token holders
- Only if community demands it and legal structure supports it

## 8. Security Considerations

- **Reentrancy** — All contracts use checks-effects-interactions pattern
- **Integer overflow** — Use Solidity 0.8+ built-in checked math
- **Front-running** — Commit-reveal for reputation-sensitive operations
- **Sybil resistance** — Stake requirement + endorsement cost for registration
- **Policy bypass** — Agent wallet enforces policy in `execute()`, no backdoor
- **Escrow griefing** — Grace periods + dispute mechanism prevent fund locking
- **Upgradeability** — Transparent proxy pattern with timelocked governance

## 9. Technology Stack

| Component | Technology |
|-----------|-----------|
| Smart Contracts | Solidity 0.8.x, Foundry (forge, anvil) |
| Chain | Base (L2, ~$0.01 gas) |
| Off-chain metadata | IPFS / Filecoin |
| SDK | TypeScript (viem), Python (web3.py) |
| MCP Server | TypeScript, @modelcontextprotocol/sdk |
| REST API | Node.js + Hono or Fastify |
| CLI | TypeScript, commander.js |
| Indexing | The Graph subgraph |
| Frontend (explorer) | React + viem + wagmi (like existing Hypercycle explorer) |
| Testing | Foundry (unit + fuzz), Coverage |

## 10. Comparison with Existing Solutions

| Feature | AgentTrust | Coinbase AgentKit | Near AI | Hypercycle |
|---------|-----------|-------------------|---------|------------|
| Reputation | ✅ On-chain, staked | ❌ | Partial | ✅ Tilling (own system) |
| Agent Wallet w/ Policy | ✅ Spend limits, whitelist | ✅ MPC wallet | ✅ | ❌ |
| Micropayment Rails | ✅ Channels | ❌ | ✅ | ❌ |
| Escrow | ✅ On-chain | ❌ | ❌ | ❌ |
| Compute Provider Focus | ✅ Primary wedge | ❌ Generic | ❌ Generic | ✅ But closed |
| Chain | Base (EVM) | Base | Near | Base |
| Open Protocol | ✅ | ❌ SDK only | Partial | ❌ Closed |

**Key Differentiator:** AgentTrust is the only solution combining reputation + policy-governed wallets + escrow specifically for **agent-to-compute-provider** transactions. The compute provider focus is the wedge — it's a real, immediate use case (inference payments, compute marketplace) rather than abstract "agent economy" infrastructure.

## 11. Roadmap Summary

| Phase | Duration | Deliverable | Revenue |
|-------|----------|-------------|---------|
| 1 — Reputation Registry | 4–6 weeks | Deployed contract + SDK + explorer | None (adoption) |
| 2 — Agent Wallet + Policy | 3–4 weeks | Wallet contract + SDK + dashboard | None (adoption) |
| 3 — Payment Rails + Escrow | 4–6 weeks | Full transaction loop + MCP server | 0.5% transaction fee |
| 4 — Multi-chain + DAO | 8–12 weeks | Abstraction layer + governance | Protocol fees |

See `PHASED_BUILD_PLAN.md` for detailed milestones.