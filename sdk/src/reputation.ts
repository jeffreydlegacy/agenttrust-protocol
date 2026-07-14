/**
 * AgentTrust Protocol — Reputation Registry Client
 *
 * Read and write operations for the on-chain reputation registry.
 */

import {
  createWalletClient,
  createPublicClient,
  http,
  type Account,
  getAddress,
  parseEther,
} from "viem";
import { baseSepolia, base } from "viem/chains";
import type { Chain } from "viem";
import reputationRegistryAbi from "./abis/ReputationRegistry.json" with { type: "json" };
import {
  type Address,
  type Hash,
  type Entity,
  type Endorsement,
  type ReputationScore,
  type ScoreParams,
  EntityType,
} from "./types.js";

const ABI = reputationRegistryAbi as any;

export class ReputationRegistry {
  private publicClient: any;
  private walletClient: any;
  private address: Address;
  private account: Account | null;

  constructor(params: {
    rpcUrl: string;
    contractAddress: Address;
    account?: Account;
    walletClient?: any;
  }) {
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
  async getScore(entity: Address): Promise<ReputationScore> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getScore",
      args: [getAddress(entity)],
    });
    const [score, normalized] = result as [bigint, bigint];
    return { score, normalized };
  }

  /**
   * Get full entity details
   */
  async getEntity(entity: Address): Promise<Entity> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getEntity",
      args: [getAddress(entity)],
    }) as any;

    // viem may return as array or object depending on ABI encoding
    if (Array.isArray(result)) {
      const [entityType, metadataHash, stake, totalTransactions, successfulTxs, slashCount, registeredAt, lastActiveAt, isFrozen] = result;
      return {
        entityType: Number(entityType) as EntityType,
        metadataHash: metadataHash as Hash,
        stake: stake as bigint,
        totalTransactions: totalTransactions as bigint,
        successfulTxs: successfulTxs as bigint,
        slashCount: slashCount as bigint,
        registeredAt: registeredAt as bigint,
        lastActiveAt: lastActiveAt as bigint,
        isFrozen: Boolean(isFrozen),
      };
    }
    // Object form
    return {
      entityType: Number(result.entityType) as EntityType,
      metadataHash: result.metadataHash as Hash,
      stake: result.stake as bigint,
      totalTransactions: result.totalTransactions as bigint,
      successfulTxs: result.successfulTxs as bigint,
      slashCount: result.slashCount as bigint,
      registeredAt: result.registeredAt as bigint,
      lastActiveAt: result.lastActiveAt as bigint,
      isFrozen: Boolean(result.isFrozen),
    };
  }

  /**
   * Check if an entity is registered
   */
  async isRegistered(entity: Address): Promise<boolean> {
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
  async isReputable(entity: Address, minScore: bigint): Promise<boolean> {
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
  async getEndorsement(endorser: Address, target: Address): Promise<Endorsement> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getEndorsement",
      args: [getAddress(endorser), getAddress(target)],
    }) as any;

    if (Array.isArray(result)) {
      const [exists, timestamp, stakeLocked] = result;
      return { exists: Boolean(exists), timestamp: timestamp as bigint, stakeLocked: stakeLocked as bigint };
    }
    return {
      exists: Boolean(result.exists),
      timestamp: result.timestamp as bigint,
      stakeLocked: result.stakeLocked as bigint,
    };
  }

  /**
   * Get endorsement count for an entity
   */
  async getEndorsementCount(entity: Address): Promise<bigint> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getEndorsementCount",
      args: [getAddress(entity)],
    });
    return result as bigint;
  }

  /**
   * Get current score parameters
   */
  async getScoreParams(): Promise<ScoreParams> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getScoreParams",
    }) as any;

    if (Array.isArray(result)) {
      const [baseScore, stakeWeight, successWeight, endorsementWeight, slashPenalty, longevityMaxBonus, longevityDailyRate] = result;
      return { baseScore, stakeWeight, successWeight, endorsementWeight, slashPenalty, longevityMaxBonus, longevityDailyRate } as ScoreParams;
    }
    return {
      baseScore: result.baseScore,
      stakeWeight: result.stakeWeight,
      successWeight: result.successWeight,
      endorsementWeight: result.endorsementWeight,
      slashPenalty: result.slashPenalty,
      longevityMaxBonus: result.longevityMaxBonus,
      longevityDailyRate: result.longevityDailyRate,
    } as ScoreParams;
  }

  // ============ Write Functions ============

  /**
   * Register a new entity in the reputation registry
   * @param type AGENT, OPERATOR, or SERVICE
   * @param metadataHash IPFS hash of off-chain metadata
   * @param stakeEth ETH stake in ether (min 0.01)
   */
  async register(
    type: EntityType,
    metadataHash: Hash,
    stakeEth: string,
  ): Promise<Hash> {
    this._requireWallet();
    const hash = await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "register",
      args: [type, metadataHash],
      value: parseEther(stakeEth),
      account: this.account!,
      chain: this.walletClient!.chain,
    });
    return hash;
  }

  /**
   * Increase stake for the caller's entity
   */
  async increaseStake(stakeEth: string): Promise<Hash> {
    this._requireWallet();
    const hash = await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "increaseStake",
      value: parseEther(stakeEth),
      account: this.account!,
      chain: this.walletClient!.chain,
    });
    return hash;
  }

  /**
   * Withdraw stake (respecting lock periods)
   */
  async withdrawStake(amountEth: string): Promise<Hash> {
    this._requireWallet();
    const hash = await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "withdrawStake",
      args: [parseEther(amountEth)],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
    return hash;
  }

  /**
   * Endorse another entity (requires stake)
   */
  async endorse(target: Address, stakeEth: string): Promise<Hash> {
    this._requireWallet();
    const hash = await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "endorse",
      args: [getAddress(target)],
      value: parseEther(stakeEth),
      account: this.account!,
      chain: this.walletClient!.chain,
    });
    return hash;
  }

  /**
   * Revoke an endorsement (after lock period)
   */
  async revokeEndorsement(target: Address): Promise<Hash> {
    this._requireWallet();
    const hash = await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "revokeEndorsement",
      args: [getAddress(target)],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
    return hash;
  }

  /**
   * Update metadata hash for the caller's entity
   */
  async updateMetadata(newMetadataHash: Hash): Promise<Hash> {
    this._requireWallet();
    const hash = await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "updateMetadata",
      args: [newMetadataHash],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
    return hash;
  }

  // ============ Private ============

  private _requireWallet(): void {
    if (!this.walletClient || !this.account) {
      throw new Error("Wallet client required for write operations. Provide an account when constructing the client.");
    }
  }

  private _getChain(rpcUrl: string) {
    if (rpcUrl.includes("sepolia")) return baseSepolia;
    if (rpcUrl.includes("127.0.0.1") || rpcUrl.includes("localhost")) {
      return {
        id: 31_337,
        name: "Anvil",
        rpcUrls: { default: { http: [rpcUrl] } },
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      } as Chain;
    }
    return base;
  }

  // ============ Contract address getter ============
  getAddress(): Address {
    return this.address;
  }
}