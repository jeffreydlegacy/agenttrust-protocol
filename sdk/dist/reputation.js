/**
 * AgentTrust Protocol — Reputation Registry Client
 *
 * Read and write operations for the on-chain reputation registry.
 */
import { createWalletClient, createPublicClient, http, getAddress, parseEther, } from "viem";
import { baseSepolia, base } from "viem/chains";
import reputationRegistryAbi from "./abis/ReputationRegistry.json" with { type: "json" };
const ABI = reputationRegistryAbi;
export class ReputationRegistry {
    publicClient;
    walletClient;
    address;
    account;
    constructor(params) {
        this.address = params.contractAddress;
        this.account = params.account ?? null;
        this.publicClient = createPublicClient({
            chain: this._getChain(params.rpcUrl),
            transport: http(params.rpcUrl),
        });
        this.walletClient =
            params.walletClient ??
                (params.account
                    ? createWalletClient({
                        chain: this._getChain(params.rpcUrl),
                        transport: http(params.rpcUrl),
                        account: params.account,
                    })
                    : null);
    }
    // ============ Read Functions ============
    /**
     * Get the reputation score for an entity
     * @returns score (0-1000+) and normalized (0-100)
     */
    async getScore(entity) {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getScore",
            args: [getAddress(entity)],
        });
        const [score, normalized] = result;
        return { score, normalized };
    }
    /**
     * Get full entity details
     */
    async getEntity(entity) {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getEntity",
            args: [getAddress(entity)],
        });
        // viem may return as array or object depending on ABI encoding
        if (Array.isArray(result)) {
            const [entityType, metadataHash, stake, totalTransactions, successfulTxs, slashCount, registeredAt, lastActiveAt, isFrozen] = result;
            return {
                entityType: Number(entityType),
                metadataHash: metadataHash,
                stake: stake,
                totalTransactions: totalTransactions,
                successfulTxs: successfulTxs,
                slashCount: slashCount,
                registeredAt: registeredAt,
                lastActiveAt: lastActiveAt,
                isFrozen: Boolean(isFrozen),
            };
        }
        // Object form
        return {
            entityType: Number(result.entityType),
            metadataHash: result.metadataHash,
            stake: result.stake,
            totalTransactions: result.totalTransactions,
            successfulTxs: result.successfulTxs,
            slashCount: result.slashCount,
            registeredAt: result.registeredAt,
            lastActiveAt: result.lastActiveAt,
            isFrozen: Boolean(result.isFrozen),
        };
    }
    /**
     * Check if an entity is registered
     */
    async isRegistered(entity) {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "isRegistered",
            args: [getAddress(entity)],
        });
        return Boolean(result);
    }
    /**
     * Check if an entity meets a minimum reputation score
     */
    async isReputable(entity, minScore) {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "isReputable",
            args: [getAddress(entity), minScore],
        });
        return Boolean(result);
    }
    /**
     * Get endorsement details
     */
    async getEndorsement(endorser, target) {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getEndorsement",
            args: [getAddress(endorser), getAddress(target)],
        });
        if (Array.isArray(result)) {
            const [exists, timestamp, stakeLocked] = result;
            return { exists: Boolean(exists), timestamp: timestamp, stakeLocked: stakeLocked };
        }
        return {
            exists: Boolean(result.exists),
            timestamp: result.timestamp,
            stakeLocked: result.stakeLocked,
        };
    }
    /**
     * Get endorsement count for an entity
     */
    async getEndorsementCount(entity) {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getEndorsementCount",
            args: [getAddress(entity)],
        });
        return result;
    }
    /**
     * Get current score parameters
     */
    async getScoreParams() {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getScoreParams",
        });
        if (Array.isArray(result)) {
            const [baseScore, stakeWeight, successWeight, endorsementWeight, slashPenalty, longevityMaxBonus, longevityDailyRate] = result;
            return { baseScore, stakeWeight, successWeight, endorsementWeight, slashPenalty, longevityMaxBonus, longevityDailyRate };
        }
        return {
            baseScore: result.baseScore,
            stakeWeight: result.stakeWeight,
            successWeight: result.successWeight,
            endorsementWeight: result.endorsementWeight,
            slashPenalty: result.slashPenalty,
            longevityMaxBonus: result.longevityMaxBonus,
            longevityDailyRate: result.longevityDailyRate,
        };
    }
    // ============ Write Functions ============
    /**
     * Register a new entity in the reputation registry
     * @param type AGENT, OPERATOR, or SERVICE
     * @param metadataHash IPFS hash of off-chain metadata
     * @param stakeEth ETH stake in ether (min 0.01)
     */
    async register(type, metadataHash, stakeEth) {
        this._requireWallet();
        const hash = await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "register",
            args: [type, metadataHash],
            value: parseEther(stakeEth),
            account: this.account,
            chain: this.walletClient.chain,
        });
        return hash;
    }
    /**
     * Increase stake for the caller's entity
     */
    async increaseStake(stakeEth) {
        this._requireWallet();
        const hash = await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "increaseStake",
            value: parseEther(stakeEth),
            account: this.account,
            chain: this.walletClient.chain,
        });
        return hash;
    }
    /**
     * Withdraw stake (respecting lock periods)
     */
    async withdrawStake(amountEth) {
        this._requireWallet();
        const hash = await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "withdrawStake",
            args: [parseEther(amountEth)],
            account: this.account,
            chain: this.walletClient.chain,
        });
        return hash;
    }
    /**
     * Endorse another entity (requires stake)
     */
    async endorse(target, stakeEth) {
        this._requireWallet();
        const hash = await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "endorse",
            args: [getAddress(target)],
            value: parseEther(stakeEth),
            account: this.account,
            chain: this.walletClient.chain,
        });
        return hash;
    }
    /**
     * Revoke an endorsement (after lock period)
     */
    async revokeEndorsement(target) {
        this._requireWallet();
        const hash = await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "revokeEndorsement",
            args: [getAddress(target)],
            account: this.account,
            chain: this.walletClient.chain,
        });
        return hash;
    }
    /**
     * Update metadata hash for the caller's entity
     */
    async updateMetadata(newMetadataHash) {
        this._requireWallet();
        const hash = await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "updateMetadata",
            args: [newMetadataHash],
            account: this.account,
            chain: this.walletClient.chain,
        });
        return hash;
    }
    // ============ Private ============
    _requireWallet() {
        if (!this.walletClient || !this.account) {
            throw new Error("Wallet client required for write operations. Provide an account when constructing the client.");
        }
    }
    _getChain(rpcUrl) {
        if (rpcUrl.includes("sepolia"))
            return baseSepolia;
        if (rpcUrl.includes("127.0.0.1") || rpcUrl.includes("localhost")) {
            return {
                id: 31_337,
                name: "Anvil",
                rpcUrls: { default: { http: [rpcUrl] } },
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            };
        }
        return base;
    }
    // ============ Contract address getter ============
    getAddress() {
        return this.address;
    }
}
//# sourceMappingURL=reputation.js.map