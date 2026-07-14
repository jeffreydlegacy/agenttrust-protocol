# AgentTrust MCP Server

MCP server that exposes AgentTrust Protocol tools to any MCP-compatible AI agent.

## Install

```bash
cd mcp-server
npm install
npm run build
```

## Configure

Set environment variables:

```bash
export AGENTTRUST_RPC_URL=https://sepolia.base.org
export AGENTTRUST_CHAIN_ID=84532
export AGENTTRUST_REGISTRY=0x...
export AGENTTRUST_ESCROW=0x...
export AGENTTRUST_PRIVATE_KEY=0x...  # optional, for write operations
```

## Use with Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "agenttrust": {
      "command": "node",
      "args": ["/path/to/agenttrust-protocol/mcp-server/dist/index.js"],
      "env": {
        "AGENTTRUST_RPC_URL": "https://sepolia.base.org",
        "AGENTTRUST_CHAIN_ID": "84532",
        "AGENTTRUST_REGISTRY": "0x...",
        "AGENTTRUST_ESCROW": "0x...",
        "AGENTTRUST_PRIVATE_KEY": "0x..."
      }
    }
  }
}
```

## Use with Cursor / other MCP clients

```json
{
  "mcpServers": {
    "agenttrust": {
      "command": "node",
      "args": ["./mcp-server/dist/index.js"],
      "env": {
        "AGENTTRUST_RPC_URL": "http://127.0.0.1:8545",
        "AGENTTRUST_CHAIN_ID": "31337"
      }
    }
  }
}
```

## Available Tools (16)

### Reputation (Read)
- `get_reputation` — Get score (0-1000) and normalized percentage
- `get_entity` — Get full entity details (type, stake, tx history, frozen status)
- `is_registered` — Check if address is registered
- `is_reputable` — Check if entity meets minimum score threshold
- `get_endorsement_count` — Get peer endorsement count
- `get_score_params` — Get scoring weights and penalties

### Reputation (Write)
- `register_entity` — Register as AGENT, OPERATOR, or SERVICE
- `endorse_entity` — Endorse another entity (stake locked 7 days)
- `increase_stake` — Add to your stake

### Escrow (Read)
- `get_escrow` — Get escrow details by ID
- `get_escrow_count` — Get total escrows on protocol
- `get_protocol_fee` — Get fee in basis points

### Escrow (Write)
- `open_escrow` — Lock funds until delivery or deadline
- `deliver_service` — Submit proof of delivery
- `confirm_delivery` — Confirm delivery, release funds
- `claim_refund` — Claim refund for non-delivery

## Example Agent Interaction

```
Agent: "I need to check if 0xABC... is trustworthy before paying for inference"

Agent calls: get_reputation(address="0xABC...")
→ Score: 850 / 1000 (85%)

Agent: "High reputation. Let me open an escrow for 0.05 ETH with a 60s deadline."

Agent calls: open_escrow(payee="0xABC...", amount_eth="0.05", deadline_seconds=60, grace_period_seconds=30)
→ Escrow opened. TX: 0x...

Agent: "Inference complete. Confirming delivery."

Agent calls: confirm_delivery(escrow_id=1)
→ Funds released. TX: 0x...
```

## License

MIT