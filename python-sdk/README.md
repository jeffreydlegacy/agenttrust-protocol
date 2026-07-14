# AgentTrust Python SDK

Python SDK for the AgentTrust Protocol — on-chain reputation, wallets, and escrow for the agent economy.

## Install

```bash
cd python-sdk
pip install -e .
```

## Quick Start

### Read reputation (no wallet needed)

```python
from agenttrust import AgentTrust

client = AgentTrust.read(rpc_url="http://127.0.0.1:8545")

# Get reputation score
score, normalized = client.reputation.get_score("0x...")
print(f"Score: {score} ({normalized}%)")

# Get entity details
entity = client.reputation.get_entity("0x...")
print(f"Type: {entity['entity_type']}, Stake: {entity['stake']} wei")

# Check if reputable
reputable = client.reputation.is_reputable("0x...", 500)
```

### Write operations (with wallet)

```python
from agenttrust import AgentTrust, EntityType

client = AgentTrust.connect(
    rpc_url="http://127.0.0.1:8545",
    private_key="0x...",
)

# Register as a SERVICE provider
tx_hash = client.reputation.register(EntityType.SERVICE, stake_eth=0.05)
print(f"TX: {tx_hash}")

# Endorse another entity
tx_hash = client.reputation.endorse("0x...", stake_eth=0.05)

# Increase stake
tx_hash = client.reputation.increase_stake(amount_eth=0.1)
```

### Escrow operations

```python
# Open escrow
tx_hash = client.escrow.open_escrow(
    payee="0xPROVIDER",
    amount_eth=0.05,
    deadline_seconds=3600,
    grace_period_seconds=1800,
)

# Confirm delivery
tx_hash = client.escrow.confirm_delivery(escrow_id=1)

# Claim refund
tx_hash = client.escrow.claim_refund(escrow_id=1)
```

### Payment channel operations

```python
# Open channel
tx_hash = client.payment.open_channel(
    payee="0xPROVIDER",
    deposit_eth=0.1,
    price_per_request_eth=0.001,
    challenge_period_seconds=7200,
)

# Check channel
channel = client.payment.get_channel(1)
print(f"State: {channel['state']}, Spent: {channel['total_spent']}")

# Request close
tx_hash = client.payment.request_close(channel_id=1)

# Finalize close (after challenge period)
tx_hash = client.payment.finalize_close(channel_id=1)
```

## API Reference

### `AgentTrust.read()` — Read-only client

### `AgentTrust.connect()` — Read + Write client (requires private_key)

### ReputationRegistry methods

| Method | Description |
|--------|-------------|
| `get_score(addr)` | Returns (score, normalized) tuple |
| `get_entity(addr)` | Returns dict with entity details |
| `is_registered(addr)` | Returns bool |
| `is_reputable(addr, min_score)` | Returns bool |
| `get_endorsement_count(addr)` | Returns int |
| `get_score_params()` | Returns dict of scoring params |
| `register(type, stake_eth)` | Register entity, returns tx hash |
| `endorse(target, stake_eth)` | Endorse entity, returns tx hash |
| `increase_stake(amount_eth)` | Add to stake, returns tx hash |

### EscrowSettlement methods

| Method | Description |
|--------|-------------|
| `get_escrow(id)` | Returns dict with escrow details |
| `get_escrow_count()` | Returns int |
| `get_protocol_fee_bps()` | Returns int (basis points) |
| `open_escrow(...)` | Open escrow, returns tx hash |
| `deliver_service(id, result_hash)` | Submit delivery proof |
| `confirm_delivery(id)` | Confirm, release funds |
| `claim_refund(id)` | Claim refund for non-delivery |

### PaymentChannel methods

| Method | Description |
|--------|-------------|
| `get_channel(id)` | Returns dict with channel details |
| `get_channel_count()` | Returns int |
| `get_channel_balance(id)` | Returns int (wei) |
| `get_request_count(id)` | Returns int |
| `open_channel(...)` | Open channel, returns tx hash |
| `request_close(id)` | Start close challenge |
| `finalize_close(id)` | Settle funds after challenge |

## Contract Addresses

### Anvil (Local — for development)
- ReputationRegistry: `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0`
- EscrowSettlement: `0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9`
- PaymentChannel: `0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9`
- AgentWallet (test): `0xbCF26943C0197d2eE0E5D05c716Be60cc2761508`

## License

MIT