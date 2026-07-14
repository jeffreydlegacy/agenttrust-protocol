/**
 * AgentTrust Protocol — Agent Wallet Client
 *
 * Deploy and manage policy-governed agent wallets.
 */

import {
  createWalletClient,
  createPublicClient,
  http,
  type Account,
  getAddress,
  parseEther,
  type Hash,
} from "viem";
import { baseSepolia, base } from "viem/chains";
import type { Chain } from "viem";
import agentWalletAbi from "./abis/AgentWallet.json" with { type: "json" };
import { type Address, type WalletPolicy } from "./types.js";

const ABI = agentWalletAbi as any;

export class AgentWalletClient {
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

  async getPolicy(): Promise<WalletPolicy> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getPolicy",
    });
    const [maxSpendPerTx, dailySpendLimit, serviceWhitelist, tokenWhitelist, expiryTimestamp, requiresReputation, minCounterpartyScore] =
      result as any[];
    return {
      maxSpendPerTx: maxSpendPerTx as bigint,
      dailySpendLimit: dailySpendLimit as bigint,
      serviceWhitelist: serviceWhitelist as Address[],
      tokenWhitelist: tokenWhitelist as Address[],
      expiryTimestamp: expiryTimestamp as bigint,
      requiresReputation: Boolean(requiresReputation),
      minCounterpartyScore: minCounterpartyScore as bigint,
    };
  }

  async getBalance(token: Address): Promise<bigint> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getBalance",
      args: [token],
    });
    return result as bigint;
  }

  async getDailySpend(): Promise<{ spentToday: bigint; resetAt: bigint }> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getDailySpend",
    });
    const [spentToday, resetAt] = result as [bigint, bigint];
    return { spentToday, resetAt };
  }

  async isFrozen(): Promise<boolean> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "isFrozen",
    });
    return Boolean(result);
  }

  // ============ Write Functions ============

  /**
   * Execute a payment from the wallet (agent or owner only)
   */
  async execute(to: Address, amountEth: string, data: string = "0x"): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "execute",
      args: [getAddress(to), "0x0000000000000000000000000000000000000000", parseEther(amountEth), data],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  /**
   * Deposit ETH into the wallet
   */
  async depositEth(amountEth: string): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "deposit",
      args: ["0x0000000000000000000000000000000000000000", parseEther(amountEth)],
      value: parseEther(amountEth),
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  /**
   * Withdraw funds (owner only)
   */
  async withdraw(token: Address, amountEth: string, to: Address): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "withdraw",
      args: [token, parseEther(amountEth), getAddress(to)],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  /**
   * Update the spending policy (owner only)
   */
  async updatePolicy(policy: WalletPolicy): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "updatePolicy",
      args: [
        policy.maxSpendPerTx,
        policy.dailySpendLimit,
        policy.serviceWhitelist,
        policy.tokenWhitelist,
        policy.expiryTimestamp,
        policy.requiresReputation,
        policy.minCounterpartyScore,
      ],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  /**
   * Freeze the wallet immediately (owner only)
   */
  async emergencyStop(): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "emergencyStop",
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  /**
   * Unfreeze the wallet (owner only)
   */
  async unfreeze(): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "unfreeze",
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  // ============ Private ============

  private _requireWallet(): void {
    if (!this.walletClient || !this.account) {
      throw new Error("Wallet client required for write operations.");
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

  getAddress(): Address {
    return this.address;
  }
}