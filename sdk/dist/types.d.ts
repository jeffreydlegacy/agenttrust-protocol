/**
 * AgentTrust Protocol — Common types
 */
export type Address = `0x${string}`;
export type Hash = `0x${string}`;
export declare enum EntityType {
    NONE = 0,
    AGENT = 1,
    OPERATOR = 2,
    SERVICE = 3
}
export interface Entity {
    entityType: EntityType;
    metadataHash: Hash;
    stake: bigint;
    totalTransactions: bigint;
    successfulTxs: bigint;
    slashCount: bigint;
    registeredAt: bigint;
    lastActiveAt: bigint;
    isFrozen: boolean;
}
export interface ScoreParams {
    baseScore: bigint;
    stakeWeight: bigint;
    successWeight: bigint;
    endorsementWeight: bigint;
    slashPenalty: bigint;
    longevityMaxBonus: bigint;
    longevityDailyRate: bigint;
}
export interface ReputationScore {
    /** Raw score 0-1000+ */
    score: bigint;
    /** Normalized 0-100 */
    normalized: bigint;
}
export interface Endorsement {
    exists: boolean;
    timestamp: bigint;
    stakeLocked: bigint;
}
export interface WalletPolicy {
    maxSpendPerTx: bigint;
    dailySpendLimit: bigint;
    serviceWhitelist: Address[];
    tokenWhitelist: Address[];
    expiryTimestamp: bigint;
    requiresReputation: boolean;
    minCounterpartyScore: bigint;
}
export declare enum EscrowState {
    NONE = 0,
    OPEN = 1,
    DELIVERED = 2,
    COMPLETED = 3,
    REFUNDED = 4,
    DISPUTED = 5,
    RESOLVED = 6
}
export interface Escrow {
    state: EscrowState;
    payer: Address;
    payee: Address;
    token: Address;
    amount: bigint;
    protocolFee: bigint;
    serviceHash: Hash;
    resultHash: Hash;
    createdAt: bigint;
    deadline: bigint;
    gracePeriod: bigint;
    disputeId: bigint;
}
export interface TransactionResult {
    hash: Hash;
    status: "success" | "reverted";
}
export interface DeployConfig {
    chainId: number;
    rpcUrl: string;
    reputationRegistryAddress: Address;
    escrowSettlementAddress?: Address;
}
//# sourceMappingURL=types.d.ts.map