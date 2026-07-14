# AgentTrust SDK

TypeScript SDK for the AgentTrust Protocol — on-chain reputation, wallets, and escrow for the agent economy.

## Install

```bash
npm install @agenttrust/sdk
```

## Quick Start

### Read reputation (no wallet needed)

```typescript
import { AgentTrust } from "@agenttrust/sdk";

const client = AgentTrust.read({
  chainId: 84532,  // Base Sepolia
  rpcUrl: "https://sepolia.base.org",
});

// Get reputation score
const { score, normalized } = await client.reputation.getScore("0x...");
console.log(`Score: ${score} (${normalized}%)`);

// Get entity details
const entity = await client.reputation.getEntity("0x...");
console.log(`Type: ${entity.entityType}, Stake: ${entity.stake} wei`);

// Check if reputable
const reputable = await client.reputation.isReputable("0x...", 500n);
```

### Write operations (with wallet)

```typescript
import { AgentTrust, EntityType } from "@agenttrust/sdk";

const client = AgentTrust.connect({
  chainId: 84532,
  rpcUrl: "https://sepolia.base.org",
  privateKey: "0x...", // your private key
});

// Register as a SERVICE provider
await client.reputation.register(
  EntityType.SERVICE,
  "0x0000000000000000000000000000000000000000000000000000000000000001",
  "0.05",  // 0.05 ETH stake
);

// Endorse another entity
await client.reputation.endorse("0x...", "0.05");

// Increase your stake
await client.reputation.increaseStake("0.1");
```

### Escrow operations

```typescript
// Open escrow — lock 0.05 ETH for an inference call
const { hash, escrowId } = await client.escrow.openEscrow(
  "0xPROVIDER_ADDRESS",
  "0.05",     // amount in ETH
  3600n,      // 1 hour deadline
  1800n,      // 30 min grace period
  "0x...",    // service agreement hash
);

// Provider delivers
await client.escrow.deliverService(escrowId, resultHash);

// Agent confirms — funds released
await client.escrow.confirmDelivery(escrowId);

// Or claim refund if no delivery
await client.escrow.claimRefund(escrowId);
```

### Agent wallet management

```typescript
import { AgentTrust, type WalletPolicy } from "@agenttrust/sdk";

const wallet = AgentTrust.wallet({
  rpcUrl: "https://sepolia.base.org",
  walletAddress: "0xWALLET_ADDRESS",
  privateKey: "0x...",
});

// Check balance
const balance = await wallet.getBalance("0x0000000000000000000000000000000000000000");

// Execute payment within policy
await wallet.execute("0xSERVICE_PROVIDER", "0.01");

// Update policy (owner only)
await wallet.updatePolicy({
  maxSpendPerTx: 1000000000000000n,   // 0.001 ETH
  dailySpendLimit: 10000000000000000n, // 0.01 ETH
  serviceWhitelist: ["0x..."],
  tokenWhitelist: [],
  expiryTimestamp: 0n,
  requiresReputation: true,
  minCounterpartyScore: 300n,
});

// Emergency freeze
await wallet.emergencyStop();
```

## API Reference

### `AgentTrust.read(config)` — Read-only client

Creates a client for querying reputation and escrow data. No wallet required.

### `AgentTrust.connect(config)` — Read + Write client

Creates a client with wallet for both reads and writes. Requires private key.

### `AgentTrust.wallet(config)` — Agent wallet client

Creates a client for managing a specific deployed AgentWallet contract.

### ReputationRegistry methods

| Method | Description |
|--------|-------------|
| `getScore(addr)` | Get score (0-1000) and normalized (0-100) |
| `getEntity(addr)` | Get full entity details |
| `isRegistered(addr)` | Check if registered |
| `isReputable(addr, minScore)` | Check min score threshold |
| `getEndorsement(endorser, target)` | Get endorsement details |
| `getEndorsementCount(addr)` | Get endorsement count |
| `getScoreParams()` | Get scoring weights and penalties |
| `register(type, metadataHash, stakeEth)` | Register new entity |
| `endorse(target, stakeEth)` | Endorse another entity |
| `revokeEndorsement(target)` | Revoke endorsement (after lock period) |
| `increaseStake(stakeEth)` | Add to your stake |
| `withdrawStake(amountEth)` | Withdraw stake |
| `updateMetadata(hash)` | Update IPFS metadata hash |

### EscrowSettlement methods

| Method | Description |
|--------|-------------|
| `getEscrow(id)` | Get escrow details |
| `getEscrowCount()` | Get total escrows |
| `getProtocolFeeBps()` | Get fee in basis points |
| `openEscrow(payee, amount, deadline, grace, hash)` | Open new escrow |
| `deliverService(id, resultHash)` | Submit delivery proof |
| `confirmDelivery(id)` | Confirm delivery, release funds |
| `claimRefund(id)` | Claim refund for non-delivery |
| `autoClaim(id)` | Auto-claim after grace period |
| `openDispute(id, evidenceHash)` | Open dispute |

### AgentWalletClient methods

| Method | Description |
|--------|-------------|
| `getPolicy()` | Get current spending policy |
| `getBalance(token)` | Get wallet balance |
| `getDailySpend()` | Get daily spend tracking |
| `isFrozen()` | Check if frozen |
| `execute(to, amount, data?)` | Execute payment within policy |
| `depositEth(amount)` | Deposit ETH |
| `withdraw(token, amount, to)` | Withdraw (owner only) |
| `updatePolicy(policy)` | Update spending policy |
| `emergencyStop()` | Freeze wallet |
| `unfreeze()` | Unfreeze wallet |

## Contract Addresses

### Base Sepolia (Testnet)
- ReputationRegistry: (to be deployed)
- EscrowSettlement: (to be deployed)

### Anvil (Local — for development)
- ReputationRegistry: `0x5FbDB2315678afecb367f032d93F642f64180aa3`
- EscrowSettlement: `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512`

## License

MIT