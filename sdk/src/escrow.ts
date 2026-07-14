/**
 * AgentTrust Protocol — Escrow Settlement Client
 *
 * Open, deliver, confirm, refund, and dispute escrows.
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
import escrowAbi from "./abis/EscrowSettlement.json" with { type: "json" };
import { type Address, type Escrow, EscrowState } from "./types.js";

const ABI = escrowAbi as any;

export class EscrowSettlement {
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
   * Get escrow details by ID
   */
  async getEscrow(escrowId: bigint): Promise<Escrow> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getEscrow",
      args: [escrowId],
    });
    const [
      state, payer, payee, token, amount, protocolFee,
      serviceHash, resultHash, createdAt, deadline, gracePeriod, disputeId,
    ] = result as any[];

    return {
      state: Number(state) as EscrowState,
      payer: payer as Address,
      payee: payee as Address,
      token: token as Address,
      amount: amount as bigint,
      protocolFee: protocolFee as bigint,
      serviceHash: resultHash as Hash, // note: serviceHash is result[6], resultHash is result[7]
      resultHash: resultHash as Hash,
      createdAt: createdAt as bigint,
      deadline: deadline as bigint,
      gracePeriod: gracePeriod as bigint,
      disputeId: disputeId as bigint,
    };
  }

  /**
   * Get total escrow count
   */
  async getEscrowCount(): Promise<bigint> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "getEscrowCount",
    });
    return result as bigint;
  }

  /**
   * Get protocol fee in basis points
   */
  async getProtocolFeeBps(): Promise<bigint> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: ABI,
      functionName: "protocolFeeBps",
    });
    return result as bigint;
  }

  // ============ Write Functions ============

  /**
   * Open a new escrow — locks funds until delivery or refund
   * @param payee Service provider address
   * @param amountEth Amount in ETH (for ETH escrows)
   * @param deadlineSeconds Delivery deadline in seconds from now
   * @param gracePeriodSeconds Grace period after delivery for confirmation
   * @param serviceHash Hash of the service agreement
   */
  async openEscrow(
    payee: Address,
    amountEth: string,
    deadlineSeconds: bigint,
    gracePeriodSeconds: bigint,
    serviceHash: Hash,
  ): Promise<{ hash: Hash; escrowId: bigint }> {
    this._requireWallet();
    const deadline = BigInt(Math.floor(Date.now() / 1000)) + deadlineSeconds;

    const hash = await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "openEscrow",
      args: [
        getAddress(payee),
        "0x0000000000000000000000000000000000000000", // ETH
        parseEther(amountEth),
        deadline,
        gracePeriodSeconds,
        serviceHash,
      ],
      value: parseEther(amountEth),
      account: this.account!,
      chain: this.walletClient!.chain,
    });

    // Wait for receipt to get the escrow ID from events
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    const escrowId = await this.getEscrowCount();

    return { hash, escrowId };
  }

  /**
   * Provider submits proof of service delivery
   */
  async deliverService(escrowId: bigint, resultHash: Hash): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "deliverService",
      args: [escrowId, resultHash],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  /**
   * Agent confirms delivery — releases funds to provider
   */
  async confirmDelivery(escrowId: bigint): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "confirmDelivery",
      args: [escrowId],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  /**
   * Agent claims refund if provider didn't deliver by deadline
   */
  async claimRefund(escrowId: bigint): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "claimRefund",
      args: [escrowId],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  /**
   * Auto-claim funds after grace period (anyone can call)
   */
  async autoClaim(escrowId: bigint): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "autoClaim",
      args: [escrowId],
      account: this.account!,
      chain: this.walletClient!.chain,
    });
  }

  /**
   * Open a dispute
   */
  async openDispute(escrowId: bigint, evidenceHash: Hash): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient!.writeContract({
      address: this.address,
      abi: ABI,
      functionName: "openDispute",
      args: [escrowId, evidenceHash],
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