/**
 * AgentTrust Protocol — TypeScript SDK
 *
 * On-chain reputation, wallets, and escrow for the agent economy.
 *
 * @example
 * ```ts
 * import { AgentTrust } from "@agenttrust/sdk";
 *
 * // Read-only (no wallet needed)
 * const trust = AgentTrust.read({
 *   chainId: 84532,
 *   rpcUrl: "https://sepolia.base.org",
 * });
 * const score = await trust.reputation.getScore("0x...");
 *
 * // Read + write (with wallet)
 * const trust = AgentTrust.connect({
 *   chainId: 84532,
 *   rpcUrl: "https://sepolia.base.org",
 *   privateKey: "0x...",
 * });
 * await trust.reputation.register(EntityType.AGENT, metadataHash, "0.05");
 * ```
 */
export { ReputationRegistry } from "./reputation.js";
export { EscrowSettlement } from "./escrow.js";
export { AgentWalletClient } from "./wallet.js";
export { PaymentChannelClient } from "./payment-channel.js";
export { CHAINS, CONTRACT_ADDRESSES } from "./chains.js";
export * from "./types.js";
import { ReputationRegistry } from "./reputation.js";
import { EscrowSettlement } from "./escrow.js";
import { AgentWalletClient } from "./wallet.js";
import type { Address, Hash } from "./types.js";
export interface AgentTrustRead {
    reputation: ReputationRegistry;
    escrow: EscrowSettlement | null;
}
export interface AgentTrustFull extends AgentTrustRead {
    escrow: EscrowSettlement;
}
/**
 * Create a read-only AgentTrust client (no wallet needed for queries)
 */
export declare function read(config: {
    chainId: number;
    rpcUrl: string;
    reputationRegistryAddress?: Address;
    escrowSettlementAddress?: Address;
}): AgentTrustRead;
/**
 * Create a full AgentTrust client with wallet for read + write operations
 */
export declare function connect(config: {
    chainId: number;
    rpcUrl: string;
    privateKey: Hash;
    reputationRegistryAddress?: Address;
    escrowSettlementAddress?: Address;
}): AgentTrustFull;
/**
 * Create an AgentWallet client for a specific deployed wallet
 */
export declare function wallet(config: {
    rpcUrl: string;
    walletAddress: Address;
    privateKey: Hash;
}): AgentWalletClient;
/**
 * Helper: compute a deterministic service hash for an escrow
 */
export declare function serviceHash(serviceDescription: string): Hash;
export declare const AgentTrust: {
    read: typeof read;
    connect: typeof connect;
    wallet: typeof wallet;
};
//# sourceMappingURL=index.d.ts.map