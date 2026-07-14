# AgentTrust Subgraph

The Graph subgraph for indexing AgentTrust Protocol events.

## Schema

| Entity | Description |
|--------|-------------|
| `Entity` | Registered agent/operator/service with reputation score, stake, tx history |
| `Endorsement` | Peer endorsement with locked stake |
| `Escrow` | Escrow transaction with full lifecycle state |
| `Channel` | Payment channel with deposit, spent, and request count |
| `ProtocolStats` | Aggregate protocol statistics |

## Deploy

### Prerequisites
```bash
npm install -g @graphprotocol/graph-cli
```

### Authenticate
```bash
graph auth --studio <API_KEY>
# Get key at https://thegraphstudio.com
```

### Deploy
```bash
# Update contract addresses in subgraph.yaml
# Then:
graph codegen
graph build
graph deploy --node https://api.thegraph.com/deploy/ --studio agenttrust-protocol
```

### Query
```graphql
# Get entity with reputation
query {
  entity(id: "0x...") {
    typeName
    stake
    score
    endorsementCount
    totalTransactions
    successfulTxs
  }
}

# Top entities by score
query {
  entities(orderBy: score, orderDirection: desc, first: 10) {
    typeName
    score
    stake
  }
}

# Recent escrows
query {
  escrows(orderBy: createdAt, orderDirection: desc, first: 5) {
    stateName
    amount
    payer { typeName }
    payee { typeName }
  }
}

# Active channels
query {
  channels(where: { state: 1 }) {
    channelId
    totalDeposited
    totalSpent
    requestCount
  }
}
```

## Events Indexed

### ReputationRegistry (10 events)
- EntityRegistered, StakeIncreased, StakeWithdrawn
- EntityEndorsed, EndorsementRevoked
- TransactionRecorded, EntitySlashed
- EntityFrozen, EntityUnfrozen, MetadataUpdated

### EscrowSettlement (7 events)
- EscrowOpened, ServiceDelivered, DeliveryConfirmed
- RefundClaimed, AutoClaimed, DisputeOpened, DisputeResolved

### PaymentChannel (6 events)
- ChannelOpened, PaymentUpdated, CloseRequested
- ChannelClosed, FundsDeposited, ChannelChallenged