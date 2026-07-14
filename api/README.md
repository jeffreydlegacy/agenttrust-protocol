# AgentTrust REST API

Read-only REST API for the AgentTrust Protocol. No auth, no rate limiting — designed for dApps, explorers, and integrations.

## Run

```bash
cd api
npm install
node index.js
```

## Environment

```bash
export AGENTTRUST_RPC_URL=http://127.0.0.1:8545
export AGENTTRUST_CHAIN_ID=31337
export AGENTTRUST_REGISTRY=0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0
export AGENTTRUST_ESCROW=0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9
export AGENTTRUST_CHANNEL=0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9
export PORT=3001
```

## Endpoints (16)

### System
| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check + config |
| GET | `/stats` | Protocol-wide statistics |
| GET | `/score-params` | Scoring weights and penalties |

### Reputation
| Method | Path | Description |
|--------|------|-------------|
| GET | `/reputation/:address` | Score (0-1000), normalized %, stars |
| GET | `/entity/:address` | Full entity record (type, stake, txs, slashes) |
| GET | `/registered/:address` | Boolean registration check |
| GET | `/reputable/:address/:minScore` | Boolean min-score threshold |
| GET | `/endorsements/:address` | Peer endorsement count |

### Escrow
| Method | Path | Description |
|--------|------|-------------|
| GET | `/escrow/:id` | Escrow details with state name |
| GET | `/escrow/count` | Total escrows |
| GET | `/escrow/fee` | Protocol fee in bps and % |

### Payment Channel
| Method | Path | Description |
|--------|------|-------------|
| GET | `/channel/:id` | Channel details with state |
| GET | `/channel/count` | Total channels |
| GET | `/channel/:id/balance` | Remaining balance |
| GET | `/channel/:id/requests` | Requests served |

## Example Responses

```bash
curl http://localhost:3001/reputation/0xf39Fd6e51aad88F6F4ce6aB8827279cfFFb92266
```
```json
{
  "address": "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  "score": "200",
  "normalized": "20",
  "stars": 1
}
```

```bash
curl http://localhost:3001/channel/1
```
```json
{
  "id": 1,
  "state": "OPEN",
  "payer": "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  "payee": "0x3c44CDdb6a900Fa2b585dD299e03D12FA4293BC0",
  "amount_per_request": "1000000000000000",
  "total_deposited": "100000000000000000",
  "total_spent": "0",
  "protocol_fee_bps": 10
}
```

## License

MIT