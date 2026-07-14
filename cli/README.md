# AgentTrust CLI

Command-line interface for the AgentTrust Protocol.

## Install

```bash
cd cli
npm install
```

## Environment

```bash
export AGENTTRUST_RPC_URL=http://127.0.0.1:8545
export AGENTTRUST_CHAIN_ID=31337
export AGENTTRUST_REGISTRY=0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0
export AGENTTRUST_ESCROW=0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9
export AGENTTRUST_CHANNEL=0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9
export AGENTTRUST_PRIVATE_KEY=0x...  # required for write operations
```

## Commands

### Read (no wallet needed)

```bash
agenttrust reputation <addr>           # Score with stars
agenttrust entity <addr>               # Full entity details
agenttrust registered <addr>           # Registration check
agenttrust reputable <addr> <min>      # Min score check
agenttrust endorse-count <addr>        # Endorsement count
agenttrust score-params               # Scoring parameters

agenttrust escrow-count                # Total escrows
agenttrust escrow <id>                 # Escrow details
agenttrust fee                         # Protocol fee

agenttrust channel-count               # Total channels
agenttrust channel <id>               # Channel details
agenttrust channel-balance <id>       # Channel balance
agenttrust request-count <id>         # Requests served
```

### Write (requires PRIVATE_KEY)

```bash
# Reputation
agenttrust register --type=AGENT --stake=0.05
agenttrust endorse <addr> --stake=0.05
agenttrust increase-stake --amount=0.1

# Wallet
agenttrust deploy-wallet --owner=0x... --agent=0x... [--max-spend=1] [--daily-limit=5]

# Escrow
agenttrust open-escrow <payee> --amount=0.05 --deadline=3600 --grace=1800
agenttrust deliver <id> --result=0x...
agenttrust confirm <id>
agenttrust refund <id>

# Payment Channel
agenttrust open-channel <payee> --deposit=0.1 --price=0.001 --challenge=7200
agenttrust close-channel <id>
agenttrust finalize-channel <id>
```

## License

MIT