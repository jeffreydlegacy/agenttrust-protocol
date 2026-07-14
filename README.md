# AgentTrust Protocol

> On-chain trust, wallet, and payment infrastructure for the autonomous agent economy.

```
┌──────────────────────────────────────────────────┐
│            AGENTTRUST PROTOCOL                    │
│                                                   │
│  Layer 1: Reputation Registry (trust)            │
│  Layer 2: Agent Wallet + Policy (custody)        │
│  Layer 3: Payment Channels (micropayments)       │
│  Layer 4: Escrow + Settlement (transaction)       │
│                                                   │
│  Chain: Base L2 | Solidity 0.8.x | Foundry       │
│  SDK: TypeScript + Python | MCP Server | REST API │
└──────────────────────────────────────────────────┘
```

## What's Built

### Smart Contracts (`/src`) — 86 tests, 0 failed
| Contract | Tests | Description |
|----------|-------|-------------|
| `ReputationRegistry.sol` | 27 ✅ | On-chain reputation: stake, endorsements, success rate, longevity, slashing |
| `AgentWallet.sol` | 16 ✅ | Policy-governed wallet: spend limits, whitelists, reputation gating, freeze |
| `PaymentChannel.sol` | 27 ✅ | Streaming micropayments: off-chain signed state, on-chain settlement, challenge |
| `EscrowSettlement.sol` | 16 ✅ | Full escrow lifecycle: open→deliver→confirm, disputes, 0.5% fee |

### 9 Deliverables

| # | Component | Location | Status |
|---|-----------|----------|--------|
| 1 | **TypeScript SDK** | `sdk/` | ✅ 7 modules, builds, tested vs Anvil |
| 2 | **Python SDK** | `python-sdk/` | ✅ web3.py-based, 10 ops tested vs Anvil |
| 3 | **MCP Server** | `mcp-server/` | ✅ 24 tools, tested via stdio |
| 4 | **CLI** | `cli/` | ✅ 23 commands, tested vs Anvil |
| 5 | **REST API** | `api/` | ✅ 16 endpoints, tested via curl |
| 6 | **Web Explorer** | `explorer/` | ✅ Renders live data in browser |
| 7 | **The Graph Subgraph** | `subgraph/` | ✅ Schema + 3 mappings + 23 event handlers |
| 8 | **Deployment Script** | `script/` | ✅ All 4 contracts deploy together |
| 9 | **Documentation** | `docs/` + READMEs | ✅ Architecture, roadmap, 7 READMEs |

### Deployed on Anvil (chain 31337)
| Contract | Address |
|----------|---------|
| ReputationRegistry | `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0` |
| EscrowSettlement | `0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9` |
| PaymentChannel | `0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9` |
| AgentWallet (test) | `0xbCF26943C0197d2eE0E5D05c716Be60cc2761508` |

### Live State on Anvil
- 1 entity registered (OPERATOR, score 200, 0.05 ETH stake)
- 1 payment channel open (0.1 ETH deposit, 0.001 ETH/request)
- 1 agent wallet deployed (5 ETH deposited, 0.5 ETH paid, 2 ETH withdrawn, freeze tested)

## Quick Start

### 1. Compile & Test
```bash
forge build
forge test          # 86 tests
```

### 2. Deploy to Anvil
```bash
anvil --port 8545 &
export PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
forge script script/DeployProtocol.s.sol:DeployProtocol --rpc-url http://127.0.0.1:8545 --broadcast
```

### 3. Use the CLI
```bash
cd cli && npm install
node index.js reputation 0xf39Fd6e51aad88F6F4ce6aB8827279cfFFb92266
node index.js channel 1
node index.js help
```

### 4. Use the Python SDK
```python
from agenttrust import AgentTrust, EntityType
client = AgentTrust.read(rpc_url="http://127.0.0.1:8545")
score, pct = client.reputation.get_score("0xf39Fd6e51aad88F6F4ce6aB8827279cfFFb92266")
```

### 5. Start the REST API
```bash
cd api && npm install && node index.js
curl http://localhost:3001/reputation/0xf39Fd6e51aad88F6F4ce6aB8827279cfFFb92266
```

### 6. Start the MCP Server (for Claude/Cursor)
```bash
cd mcp-server && npm install && npm run build
AGENTTRUST_RPC_URL=http://127.0.0.1:8545 node dist/index.js
```

### 7. Open the Explorer
```bash
open explorer/index.html
```

## Deploy to Base Sepolia
```bash
export PRIVATE_KEY=<your_key>
forge script script/DeployProtocol.s.sol:DeployProtocol --rpc-url https://sepolia.base.org --broadcast
```

## Project Structure
```
agenttrust-protocol/
├── src/                          # 4 Solidity contracts + 4 interfaces
├── test/                         # 86 Foundry tests (4 suites)
├── script/                        # Deployment scripts
├── sdk/                          # TypeScript SDK (viem)
├── python-sdk/                   # Python SDK (web3.py)
├── mcp-server/                   # MCP server (24 tools)
├── cli/                          # CLI (23 commands)
├── api/                          # REST API (16 endpoints)
├── explorer/                     # Web explorer
├── subgraph/                     # The Graph subgraph
├── docs/                         # Architecture + roadmap
└── READMEs throughout
```

## License

MIT