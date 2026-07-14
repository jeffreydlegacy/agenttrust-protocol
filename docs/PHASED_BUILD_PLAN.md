# AgentTrust Protocol — Phased Build Plan

## Overview

Four phases, each delivering a standalone, usable artifact. No phase depends on the next — each builds on the previous but remains independently valuable.

---

## Phase 1 — Reputation Registry (Weeks 1–6)

**Goal:** Deploy an on-chain reputation registry that anyone can query. Establish AgentTrust as the trust layer for agent transactions.

### Week 1–2: Contract Development
- [ ] Set up Foundry project (forge init, install deps)
- [ ] Implement `ReputationRegistry.sol` (already drafted)
- [ ] Write unit tests for all functions:
  - Registration with stake
  - Stake increase/withdrawal with lock checks
  - Endorsement flow (create, revoke, lock period)
  - Transaction recording
  - Score computation (all factors: stake, success rate, endorsements, longevity, slashes)
  - Edge cases: unregistered entity, frozen entity, insufficient stake
- [ ] Fuzz tests for score computation (avoid overflow/underflow)
- [ ] Gas optimization pass

### Week 3: Deploy to Base Testnet
- [ ] Deploy to Base Sepolia (testnet)
- [ ] Verify contract on Basescan
- [ ] Seed with 10–20 test entities (agents, operators, services)
- [ ] Generate test endorsements and transactions
- [ ] Validate score computations match expected values

### Week 4–5: SDK + API
- [ ] TypeScript SDK (`@agenttrust/sdk`)
  - `register()`, `getScore()`, `endorse()`, `getEntity()`
  - Uses viem for EVM interactions
- [ ] Python SDK (`agenttrust`)
  - Same API surface, uses web3.py
- [ ] REST API (read-only)
  - `GET /reputation/:address` → score + entity details
  - `GET /entity/:address` → full entity record
  - `GET /stats` → protocol-wide stats (entity count, avg score, total stake)
  - `GET /leaderboard` → top entities by score

### Week 6: Explorer + Launch
- [ ] Web explorer (React + wagmi + viem)
  - Search any address → see reputation score, history, endorsements
  - Leaderboard view
  - Registration flow (connect wallet, stake, register)
- [ ] The Graph subgraph for indexing
- [ ] Documentation site (high-level, API reference)
- [ ] Public launch: Twitter/X, Hacker News, dev communities

**Deliverables:**
- Deployed ReputationRegistry on Base mainnet
- TS + Python SDKs
- REST API
- Web explorer
- Documentation

**Success Metrics:**
- 50+ registered entities in first month
- 500+ reputation queries via API
- Featured in at least 2 developer newsletters/communities

---

## Phase 2 — Agent Wallet + Policy Engine (Weeks 7–10)

**Goal:** Give agents controlled spending capability with operator-defined policies.

### Week 7–8: Contract Development
- [ ] Implement `AgentWallet.sol` (already drafted)
- [ ] Unit tests for all policy checks:
  - Max spend per tx
  - Daily spend limit (with rolling 24h reset)
  - Service whitelist enforcement
  - Token whitelist enforcement
  - Reputation gating (integration with Layer 1)
  - Policy expiry
  - Emergency freeze / unfreeze
  - Operator-only withdrawal
- [ ] Integration test: wallet + reputation registry
- [ ] Gas optimization

### Week 9: Deploy + SDK
- [ ] Deploy to Base mainnet
- [ ] Add wallet functions to TS + Python SDKs:
  - `deployWallet(policy)`, `execute()`, `deposit()`, `withdraw()`
  - `updatePolicy()`, `emergencyStop()`
- [ ] Add wallet management to REST API:
  - `GET /wallet/:address/policy`
  - `GET /wallet/:address/balance/:token`
  - `GET /wallet/:address/daily-spend`

### Week 10: Dashboard + MCP Server
- [ ] Operator dashboard (web app)
  - Deploy new agent wallet with custom policy
  - View all agent wallets for connected operator
  - Monitor spend, adjust policies in real-time
  - Emergency controls (freeze, withdraw)
- [ ] MCP server (TypeScript)
  - Tools: `query_reputation`, `open_escrow`, `confirm_delivery`, `get_balance`
  - Allows any MCP-compatible agent (Claude, Cursor, etc.) to interact with AgentTrust
- [ ] Documentation update

**Deliverables:**
- Deployed AgentWallet contract
- Updated SDKs with wallet management
- Operator dashboard
- MCP server for agent integration
- Documentation

**Success Metrics:**
- 20+ agent wallets deployed
- First real agent-to-service transaction via wallet
- MCP server integrated with at least 1 agent framework

---

## Phase 3 — Payment Rails + Escrow (Weeks 11–16)

**Goal:** Complete the transaction loop — agents can pay providers through escrow with automatic settlement.

### Week 11–12: Escrow Contract
- [ ] Implement `EscrowSettlement.sol` (already drafted)
- [ ] Unit tests for full escrow lifecycle:
  - Open → deliver → confirm → release
  - Open → no delivery → refund
  - Open → deliver → no confirm → auto-claim
  - Open → dispute → resolve (both outcomes)
  - Fee calculation and distribution
- [ ] Integration test: wallet + reputation + escrow (full flow)
- [ ] Gas optimization

### Week 13: Payment Channels
- [ ] Implement `PaymentChannel.sol` for streaming micropayments
  - Open channel with deposit
  - Off-chain payment tracking (signed state updates)
  - On-chain settlement
  - Dispute mechanism for stale states
- [ ] Unit tests for channel lifecycle

### Week 14: Deploy + SDK
- [ ] Deploy both contracts to Base mainnet
- [ ] SDK updates:
  - `openEscrow()`, `deliverService()`, `confirmDelivery()`, `claimRefund()`
  - `openChannel()`, `pay()`, `closeChannel()`
- [ ] REST API updates:
  - `POST /escrow` — open escrow
  - `GET /escrow/:id` — escrow status
  - `GET /escrow/payer/:address` — list escrows for payer
  - `GET /escrow/payee/:address` — list escrows for payee

### Week 15: End-to-End Integration
- [ ] Build reference integration: agent pays for inference
  - Agent uses wallet to open escrow
  - Provider (compute node) delivers inference result
  - Agent confirms, funds released
  - Reputation updated for both parties
- [ ] MCP server updates with full transaction tools
- [ ] Developer tutorial: "How to make your agent pay for compute"

### Week 16: Launch
- [ ] Protocol fee activation (0.5% per transaction)
- [ ] Fee collector = your operator wallet (0x883cde03 or new dedicated address)
- [ ] Documentation: full protocol docs, integration guides
- [ ] Public launch announcement
- [ ] Demo video: agent autonomously paying for inference

**Deliverables:**
- Deployed EscrowSettlement + PaymentChannel contracts
- Full transaction loop working end-to-end
- Reference integration with inference provider
- MCP server with complete tool set
- Revenue stream active (0.5% protocol fee)

**Success Metrics:**
- 100+ escrow transactions in first month
- $1,000+ transaction volume
- 3+ service providers accepting AgentTrust escrow
- Protocol fee revenue: ~$5+ first month (starts small, scales with volume)

---

## Phase 4 — Scale + Multi-chain (Weeks 17–28)

**Goal:** Expand beyond Base, add governance, and pursue partnerships.

### Weeks 17–20: Multi-chain
- [ ] Abstract chain interactions in SDK
- [ ] Deploy to Arbitrum, Optimism
- [ ] Cross-chain reputation aggregation (index all chains)
- [ ] Unified API queries across chains

### Weeks 21–24: Governance
- [ ] Deploy governance contract (parameter updates, slash approvals)
- [ ] Staked-based voting for protocol parameters
- [ ] Dispute resolution DAO (staked arbitrators)
- [ ] Transparent upgrade process (timelocked proxy)

### Weeks 25–28: Partnerships + Ecosystem
- [ ] Integrate with 2–3 AI agent frameworks (LangChain, CrewAI, AutoGen)
- [ ] Partnership with 1–2 compute providers (beyond Hypercycle)
- [ ] Agent marketplace: providers list services, agents discover and transact
- [ ] Grants program for developers building on AgentTrust

**Deliverables:**
- Multi-chain deployment (Base + Arbitrum + Optimism)
- Governance system
- 2–3 framework integrations
- Service marketplace MVP
- Grants program

**Success Metrics:**
- 1,000+ registered entities
- 10,000+ transactions
- $50K+ monthly volume
- 3+ supported chains
- $250+ monthly protocol fee revenue

---

## Revenue Model

| Source | Phase | Rate | Notes |
|--------|-------|------|-------|
| Escrow transaction fee | Phase 3+ | 0.5% | Per completed transaction |
| Payment channel settlement fee | Phase 3+ | 0.1% | On channel close |
| Premium API tier | Phase 4+ | $99/mo | Higher rate limits, webhooks, analytics |
| Enterprise integration | Phase 4+ | Custom | White-label, SLAs, dedicated support |

**Break-even estimate:** ~$50K monthly transaction volume (at 0.5% fee = $250/mo covers infrastructure costs)

**Scale revenue:** At $1M monthly volume → $5,000/mo protocol fees

---

## Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| Smart contract bug | Professional audit before mainnet (Phase 3), bug bounty program |
| No adoption | Ship Phase 1 free + open source, build reference integrations, leverage existing Hypercycle network |
| Regulatory uncertainty | No protocol token in Phase 1–3, fees in stablecoins, legal review before any token launch |
| Competition (Coinbase, etc.) | Focus on compute provider wedge — they're building generic, we're building specific |
| Gas cost spikes | Base L2 keeps gas ~$0.01; payment channels batch micropayments off-chain |
| Agent security (key compromise) | Operator policy limits blast radius; emergency freeze; optional multisig operator |

---

## What You Can Start This Week

1. **Install Foundry** and compile the contracts I've already written
2. **Run local tests** — `forge test` against the drafted contracts
3. **Deploy to Base Sepolia** — get a testnet deployment live
4. **Register your first entity** — your operator address (0x07e82f42) as ENTITY.OPERATOR
5. **Query the score** — validate the formula works as expected

The contracts are written. The architecture is designed. The path is clear. Phase 1 is a 6-week sprint from here.