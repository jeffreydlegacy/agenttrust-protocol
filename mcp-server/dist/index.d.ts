/**
 * AgentTrust MCP Server
 *
 * Exposes AgentTrust Protocol functions as MCP tools so any MCP-compatible
 * AI agent (Claude, Cursor, etc.) can:
 *   - Query on-chain reputation scores
 *   - Register entities (agents, operators, services)
 *   - Open and settle escrows
 *   - Manage agent wallets
 *
 * Configuration via environment variables:
 *   AGENTTRUST_RPC_URL     - RPC endpoint (default: http://127.0.0.1:8545)
 *   AGENTTRUST_CHAIN_ID    - Chain ID (default: 31337)
 *   AGENTTRUST_REGISTRY    - ReputationRegistry contract address
 *   AGENTTRUST_ESCROW      - EscrowSettlement contract address
 *   AGENTTRUST_PRIVATE_KEY - Private key for write operations (optional)
 */
export {};
