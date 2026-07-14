/**
 * AgentTrust Protocol — Reputation Registry Client
 *
 * Read and write operations for the on-chain reputation registry.
 */
import { type Account } from "viem";
import { type Address, type Hash, type Entity, type Endorsement, type ReputationScore, type ScoreParams, EntityType } from "./types.js";
export declare class ReputationRegistry {
    private publicClient;
    private walletClient;
    private address;
    private account;
    constructor(params: {
        rpcUrl: string;
        contractAddress: Address;
        account?: Account;
        walletClient?: any;
    });
    /**
     * Get the reputation score for an entity
     * @returns score (0-1000+) and normalized (0-100)
     */
    getScore(entity: Address): Promise<ReputationScore>;
    /**
     * Get full entity details
     */
    getEntity(entity: Address): Promise<Entity>;
    /**
     * Check if an entity is registered
     */
    isRegistered(entity: Address): Promise<boolean>;
    /**
     * Check if an entity meets a minimum reputation score
     */
    isReputable(entity: Address, minScore: bigint): Promise<boolean>;
    /**
     * Get endorsement details
     */
    getEndorsement(endorser: Address, target: Address): Promise<Endorsement>;
    /**
     * Get endorsement count for an entity
     */
    getEndorsementCount(entity: Address): Promise<bigint>;
    /**
     * Get current score parameters
     */
    getScoreParams(): Promise<ScoreParams>;
    /**
     * Register a new entity in the reputation registry
     * @param type AGENT, OPERATOR, or SERVICE
     * @param metadataHash IPFS hash of off-chain metadata
     * @param stakeEth ETH stake in ether (min 0.01)
     */
    register(type: EntityType, metadataHash: Hash, stakeEth: string): Promise<Hash>;
    /**
     * Increase stake for the caller's entity
     */
    increaseStake(stakeEth: string): Promise<Hash>;
    /**
     * Withdraw stake (respecting lock periods)
     */
    withdrawStake(amountEth: string): Promise<Hash>;
    /**
     * Endorse another entity (requires stake)
     */
    endorse(target: Address, stakeEth: string): Promise<Hash>;
    /**
     * Revoke an endorsement (after lock period)
     */
    revokeEndorsement(target: Address): Promise<Hash>;
    /**
     * Update metadata hash for the caller's entity
     */
    updateMetadata(newMetadataHash: Hash): Promise<Hash>;
    private _requireWallet;
    private _getChain;
    getAddress(): Address;
}
//# sourceMappingURL=reputation.d.ts.map